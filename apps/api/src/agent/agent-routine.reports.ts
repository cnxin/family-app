import { EntityManager, IsNull } from 'typeorm';
import { householdToday, startOfHouseholdDay } from '@family/shared';
import {
  AgentRoutine,
  AgentRoutineItem,
  AgentSetting,
  Member,
  Notification,
} from '../entities';
import {
  addDateDays,
  buildRoutineDigest,
  type EnqueueRoutineNotificationInput,
  householdDayBounds,
  householdWeekBounds,
  nextScheduledAt,
  nextWeeklyAfter,
  ownerUser,
  queryHouseholdTimezone,
  queuePendingRoutineItem,
  type RoutineReaders,
  SHANGHAI_TIME_ZONE,
  untrustedText,
} from './agent-routine.helpers';

export async function collectRoutineExpiryItems(
  manager: EntityManager,
  householdId: string,
  now: Date,
  timezone = SHANGHAI_TIME_ZONE,
) {
  const { date: today, start, end } = householdDayBounds(timezone, now);
  const through = addDateDays(today, 14);

  await manager.query(
    `INSERT INTO agent_routine_items (
       "householdId", "routineKind", "sourceType", "sourceId", summary, status
     )
     SELECT candidate."householdId", 'nightly_digest', 'subscription_renewal',
            candidate.id::text,
            format(
              '订阅「%s」将在 %s 天后（%s 月 %s 日）到期',
              candidate.name,
              candidate."renewsOn" - $2::date,
              extract(month FROM candidate."renewsOn")::int,
              extract(day FROM candidate."renewsOn")::int
            ),
            'pending'
     FROM (
       SELECT id, "householdId", name, "renewsOn"
       FROM home_assets
       WHERE "householdId" = $1
         AND category = 'subscription'
         AND status = 'active'
         AND "renewsOn" IS NOT NULL
         AND "renewsOn" >= $2::date
         AND "renewsOn" <= $3::date
       ORDER BY "renewsOn" ASC, id ASC
       LIMIT 5
     ) candidate
     WHERE NOT EXISTS (
       SELECT 1
       FROM agent_routine_items existing
       WHERE existing."householdId" = candidate."householdId"
         AND existing."routineKind" = 'nightly_digest'
         AND existing."sourceType" = 'subscription_renewal'
         AND existing."sourceId" = candidate.id::text
         AND existing.status IN ('pending', 'digested')
         AND existing."createdAt" >= $4
         AND existing."createdAt" < $5
     )`,
    [householdId, today, through, start, end],
  );

  await manager.query(
    `INSERT INTO agent_routine_items (
       "householdId", "routineKind", "sourceType", "sourceId", summary, status
     )
     SELECT candidate."householdId", 'nightly_digest', 'medicine_expiry',
            candidate.id::text,
            format(
              '药品「%s」将在 %s 天后（%s 月 %s 日）到期',
              candidate.name,
              candidate."expiresOn" - $2::date,
              extract(month FROM candidate."expiresOn")::int,
              extract(day FROM candidate."expiresOn")::int
            ),
            'pending'
     FROM (
       SELECT batch.id, batch."householdId", item.name, batch."expiresOn"
       FROM inventory_batches batch
       INNER JOIN inventory_items item
         ON item.id = batch."inventoryItemId"
        AND item."householdId" = batch."householdId"
       WHERE batch."householdId" = $1
         AND item.category = '药品'
         AND batch.quantity > 0
         AND batch."expiresOn" IS NOT NULL
         AND batch."expiresOn" >= $2::date
         AND batch."expiresOn" <= $3::date
       ORDER BY batch."expiresOn" ASC, batch.id ASC
       LIMIT 5
     ) candidate
     WHERE NOT EXISTS (
       SELECT 1
       FROM agent_routine_items existing
       WHERE existing."householdId" = candidate."householdId"
         AND existing."routineKind" = 'nightly_digest'
         AND existing."sourceType" = 'medicine_expiry'
         AND existing."sourceId" = candidate.id::text
         AND existing.status IN ('pending', 'digested')
         AND existing."createdAt" >= $4
         AND existing."createdAt" < $5
     )`,
    [householdId, today, through, start, end],
  );
}

export async function sendNightlyDigestReport(
  manager: EntityManager,
  routine: AgentRoutine,
  owner: Member,
  now: Date,
  readers: Pick<RoutineReaders, 'calendar' | 'smartHome'>,
  timezone = SHANGHAI_TIME_ZONE,
) {
  await collectRoutineExpiryItems(manager, routine.householdId, now, timezone);
  const pending = await manager.getRepository(AgentRoutineItem).find({
    where: {
      householdId: routine.householdId,
      routineKind: 'nightly_digest',
      status: 'pending',
    },
    order: { createdAt: 'ASC' },
    take: 100,
  });
  const date = householdToday(timezone, now);
  const [calendarEntries, smartHomeNotes] = await Promise.all([
    readers.calendar.list(date, date, ownerUser(owner)),
    readers.smartHome
      .inspect(routine.householdId, timezone, date, now)
      .catch(() => []),
  ]);
  const { body, digestedIds } = buildRoutineDigest(
    pending,
    calendarEntries,
    smartHomeNotes,
  );
  const notifications = manager.getRepository(Notification);
  await notifications.save(
    notifications.create({
      householdId: routine.householdId,
      recipientId: owner.id,
      module: 'agent',
      type: 'agent_nightly_digest',
      sourceId: routine.id,
      title: '家庭小管家每晚汇总'.slice(0, 160),
      body: body.slice(0, 500),
      targetPath: '/assistant',
    }),
  );
  if (digestedIds.length) {
    await manager
      .getRepository(AgentRoutineItem)
      .createQueryBuilder()
      .update()
      .set({ status: 'digested', digestedAt: now })
      .whereInIds(digestedIds)
      .execute();
  }
}

export async function sendWeeklyRoutineReport(
  manager: EntityManager,
  routine: AgentRoutine,
  owner: Member,
  now: Date,
  readers: Pick<RoutineReaders, 'calendar' | 'shopping' | 'inventory'>,
  timezone = SHANGHAI_TIME_ZONE,
) {
  const endDate = householdToday(timezone, now);
  const startDate = addDateDays(endDate, -6);
  const dates = Array.from({ length: 7 }, (_, index) =>
    addDateDays(startDate, index),
  );
  const start = startOfHouseholdDay(timezone, startDate);
  const end = startOfHouseholdDay(timezone, addDateDays(endDate, 1));
  const [calendarEntries, shoppingLists, inventoryItems, blockedCount] =
    await Promise.all([
      readers.calendar.list(startDate, endDate, ownerUser(owner)),
      Promise.all(dates.map((date) => readers.shopping.list(routine.householdId, date))),
      readers.inventory.list(routine.householdId),
      manager
        .getRepository(AgentRoutineItem)
        .createQueryBuilder('item')
        .where('item.householdId = :householdId', {
          householdId: routine.householdId,
        })
        .andWhere('item.createdAt >= :start', { start })
        .andWhere('item.createdAt < :end', { end })
        .getCount(),
    ]);

  const completedTasks = calendarEntries.filter(
    (entry) => entry.module === 'task' && entry.status === 'done',
  ).length;
  const menus = calendarEntries.filter((entry) => entry.module === 'menu');
  const completedMenus = menus.filter((entry) => entry.status === 'done').length;
  const shoppingItems = shoppingLists.flat();
  const checkedShoppingItems = shoppingItems.filter((item) => item.checked).length;
  const inventoryAlerts = inventoryItems.filter(
    (item) =>
      Number(item.quantity) <= Number(item.lowStockThreshold) ||
      (item.batchSummary?.expiringCount ?? 0) > 0 ||
      (item.batchSummary?.expiredCount ?? 0) > 0,
  ).length;
  const body = [
    `本周回顾（${startDate} 至 ${endDate}）`,
    `完成任务 ${completedTasks} 项；菜单执行 ${completedMenus}/${menus.length} 餐。`,
    `购物清单完成 ${checkedShoppingItems}/${shoppingItems.length} 项；当前库存告警 ${inventoryAlerts} 项。`,
    `本周受通知上限或通知关闭影响进入汇总 ${blockedCount} 项。`,
  ]
    .join('\n')
    .slice(0, 500);

  const notifications = manager.getRepository(Notification);
  await notifications.save(
    notifications.create({
      householdId: routine.householdId,
      recipientId: owner.id,
      module: 'agent',
      type: 'agent_weekly_report',
      sourceId: routine.id,
      title: '家庭小管家每周回顾'.slice(0, 160),
      body,
      targetPath: '/assistant',
    }),
  );
}

export async function enqueueRoutineNotificationTx(
  manager: EntityManager,
  input: EnqueueRoutineNotificationInput,
) {
  const setting = await manager
    .getRepository(AgentSetting)
    .createQueryBuilder('setting')
    .where('setting.householdId = :householdId', {
      householdId: input.householdId,
    })
    .setLock('pessimistic_write')
    .getOne();

  const notifications = manager.getRepository(Notification);
  const existing = await notifications.findOneBy({
    householdId: input.householdId,
    module: 'agent',
    type: untrustedText(input.type, 64),
    sourceId: input.sourceId,
  });
  if (existing) {
    return { delivered: false, queued: false, duplicate: true };
  }

  if (!setting?.routineNotificationsEnabled) {
    const queued = await queuePendingRoutineItem(manager, input);
    return { delivered: false, queued, duplicate: !queued };
  }

  const timezone = await queryHouseholdTimezone(manager, input.householdId);
  const { start, end } = householdDayBounds(timezone);
  const sentToday = await notifications
    .createQueryBuilder('notification')
    .where('notification.householdId = :householdId', {
      householdId: input.householdId,
    })
    .andWhere('notification.module = :module', { module: 'agent' })
    .andWhere('notification.createdAt >= :start', { start })
    .andWhere('notification.createdAt < :end', { end })
    .getCount();
  if (sentToday >= setting.dailyRoutineNotificationLimit) {
    const queued = await queuePendingRoutineItem(manager, input);
    return { delivered: false, queued, duplicate: !queued };
  }

  const owner = await manager.getRepository(Member).findOne({
    where: {
      householdId: input.householdId,
      role: 'owner',
      disabledAt: IsNull(),
    },
    order: { createdAt: 'ASC' },
  });
  if (!owner) {
    const queued = await queuePendingRoutineItem(manager, input);
    return { delivered: false, queued, duplicate: !queued };
  }

  await notifications.save(
    notifications.create({
      householdId: input.householdId,
      recipientId: owner.id,
      module: 'agent',
      type: untrustedText(input.type, 64),
      sourceId: input.sourceId,
      title: untrustedText(input.title, 160) || '家庭小管家提醒',
      body: untrustedText(input.summary, 500) || null,
      targetPath: untrustedText(input.targetPath, 500) || '/assistant',
    }),
  );
  return { delivered: true, queued: false, duplicate: false };
}

export async function dispatchDueRoutineRow(
  manager: EntityManager,
  routine: AgentRoutine,
  now: Date,
  readers: RoutineReaders,
) {
  const routines = manager.getRepository(AgentRoutine);
  const notifications = manager.getRepository(Notification);
  const timezone = await queryHouseholdTimezone(manager, routine.householdId);
  const advance = async () => {
    routine.lastRunAt = now;
    routine.nextRunAt =
      routine.kind === 'weekly_report'
        ? nextWeeklyAfter(routine, now, timezone)
        : nextScheduledAt(routine.scheduleHour, routine.scheduleMinute, now, timezone);
    await routines.save(routine);
  };
  try {
    const setting = await manager
      .getRepository(AgentSetting)
      .findOneBy({ householdId: routine.householdId });
    if (!setting?.routineNotificationsEnabled) {
      await advance();
      return;
    }
    const owner = await manager.getRepository(Member).findOne({
      where: {
        householdId: routine.householdId,
        role: 'owner',
        disabledAt: IsNull(),
      },
      order: { createdAt: 'ASC' },
    });
    if (!owner) {
      console.error(
        JSON.stringify({
          event: 'agent_routine_owner_unavailable',
          errorName: 'OwnerUnavailable',
        }),
      );
      await advance();
      return;
    }
    const window =
      routine.kind === 'weekly_report'
        ? householdWeekBounds(timezone, now)
        : householdDayBounds(timezone, now);
    const notificationType =
      routine.kind === 'weekly_report'
        ? 'agent_weekly_report'
        : 'agent_nightly_digest';
    const duplicate = await notifications
      .createQueryBuilder('notification')
      .where('notification.householdId = :householdId', {
        householdId: routine.householdId,
      })
      .andWhere('notification.module = :module', { module: 'agent' })
      .andWhere('notification.type = :type', { type: notificationType })
      .andWhere('notification.sourceId = :sourceId', { sourceId: routine.id })
      .andWhere('notification.createdAt >= :start', { start: window.start })
      .andWhere('notification.createdAt < :end', { end: window.end })
      .getOne();
    if (!duplicate) {
      if (routine.kind === 'weekly_report') {
        await sendWeeklyRoutineReport(manager, routine, owner, now, readers, timezone);
      } else {
        await sendNightlyDigestReport(manager, routine, owner, now, readers, timezone);
      }
    }
    await advance();
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'agent_routine_row_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
    await advance();
  }
}
