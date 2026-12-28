import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { recordActivity } from '../activities/activity-log';
import { JwtUser } from '../auth/jwt.guard';
import {
  CalendarEvent,
  Household,
  HouseholdMedia,
  MaintenancePlan,
  MealType,
  Menu,
  TravelPlan,
  Visit,
} from '../entities';
import { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import type { CreateCalendarEventBody, UpdateCalendarEventBody } from '@family/contracts';
import { addDays, householdToday, parseDateOnly, startOfHouseholdDay } from '@family/shared';
import { MEAL_LABELS, MEAL_ORDER, normalizeEventInput } from './calendar.helpers';

export { normalizeEventInput };

@Injectable()
export class CalendarService {
  constructor(
    @InjectRepository(CalendarEvent)
    private readonly events: Repository<CalendarEvent>,
    @InjectRepository(Menu) private readonly menus: Repository<Menu>,
    @InjectRepository(HouseholdMedia)
    private readonly householdMedia: Repository<HouseholdMedia>,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    @InjectRepository(Household) private readonly households: Repository<Household>,
    @InjectRepository(MaintenancePlan)
    private readonly maintenancePlans: Repository<MaintenancePlan>,
    @InjectRepository(TravelPlan)
    private readonly travelPlans: Repository<TravelPlan>,
    private readonly facades: PluginFacadeRegistry,
  ) {}

  async list(start: string, end: string, user: JwtUser) {
    const startTime = parseDateOnly(start, '开始日期');
    const endTime = parseDateOnly(end, '结束日期');
    if (startTime > endTime) {
      throw new BadRequestException('开始日期不能晚于结束日期');
    }
    if ((endTime - startTime) / 86_400_000 > 370) {
      throw new BadRequestException('单次最多查询 371 天');
    }

    const timezone = (await this.households.findOneByOrFail({ id: user.householdId })).timezone;
    const visitStart = startOfHouseholdDay(timezone, start);
    const visitEnd = new Date(startOfHouseholdDay(timezone, addDays(end, 1)).getTime() - 1);

    const [
      events,
      menuRows,
      taskRows,
      mediaRows,
      visits,
      maintenancePlans,
      travelPlans,
    ] =
      await Promise.all([
        this.events.find({
          where: { householdId: user.householdId, date: Between(start, end) },
          order: { date: 'ASC', startsAt: 'ASC', createdAt: 'ASC' },
        }),
      this.menus
        .createQueryBuilder('menu')
        .innerJoin('menu.items', 'item', 'item.status != :rejected', {
          rejected: 'rejected',
        })
        .select('menu.id', 'sourceId')
        .addSelect('menu.date', 'date')
        .addSelect('menu.mealType', 'mealType')
        .addSelect('menu.status', 'status')
        .addSelect('COUNT(item.id)', 'itemCount')
        .where('menu.householdId = :householdId', {
          householdId: user.householdId,
        })
        .andWhere('menu.date >= :start', { start })
        .andWhere('menu.date <= :end', { end })
        .groupBy('menu.id')
        .addGroupBy('menu.date')
        .addGroupBy('menu.mealType')
        .addGroupBy('menu.status')
        .getRawMany<{
          sourceId: string;
          date: string | Date;
          mealType: MealType;
          status: 'open' | 'done';
          itemCount: string;
        }>(),
      // 任务条目走任务门面（J1b），不 import 任务目录
      this.facades.get('tasks').listOccurrences(start, end, user),
      this.householdMedia.find({
        where: {
          householdId: user.householdId,
          scheduledFor: Between(start, end),
        },
        relations: { mediaTitle: true },
        order: { scheduledFor: 'ASC', updatedAt: 'DESC' },
      }),
      this.visits.find({
        where: {
          householdId: user.householdId,
          status: 'scheduled',
          startsAt: Between(visitStart, visitEnd),
        },
        relations: { hostMember: true, guests: { guest: true } },
        order: { startsAt: 'ASC' },
      }),
      this.maintenancePlans.find({
        where: {
          householdId: user.householdId,
          isEnabled: true,
          nextDueDate: Between(start, end),
        },
        relations: { asset: true },
        order: { nextDueDate: 'ASC', createdAt: 'ASC' },
      }),
      this.travelPlans.find({
        where: {
          householdId: user.householdId,
          startDate: Between(start, end),
        },
        relations: { items: true },
        order: { startDate: 'ASC', createdAt: 'ASC' },
      }),
    ]);

    const rows = [
      ...menuRows.map((menu) => {
        const date =
          menu.date instanceof Date
            ? menu.date.toISOString().slice(0, 10)
            : String(menu.date).slice(0, 10);
        const itemCount = Number(menu.itemCount);
        return {
          id: `menu:${menu.sourceId}`,
          sourceId: menu.sourceId,
          module: 'menu' as const,
          date,
          startsAt: null,
          endsAt: null,
          title: `${MEAL_LABELS[menu.mealType]}菜单`,
          summary: `${itemCount} 道菜`,
          status: menu.status,
          targetPath: `/kitchen?date=${date}&mealType=${menu.mealType}`,
          metadata: { mealType: menu.mealType, itemCount },
        };
      }),
      ...events.map((event) => ({
        id: `calendar:${event.id}`,
        sourceId: event.id,
        module: 'calendar' as const,
        date: event.date,
        startsAt: event.startsAt?.toISOString() ?? null,
        endsAt: event.endsAt?.toISOString() ?? null,
        title: event.title,
        summary: event.note,
        status: 'scheduled',
        targetPath: `/calendar?date=${event.date}&eventId=${event.id}`,
        metadata: {
          createdById: event.createdById,
          createdByName: event.createdBy.name,
          canManage:
            event.createdById === user.memberId ||
            user.role === 'owner' ||
            user.role === 'admin',
        },
      })),
      ...taskRows.map((occurrence) => ({
        id: `task:${occurrence.taskId}:${occurrence.dueDate}`,
        sourceId: occurrence.taskId,
        module: 'task' as const,
        date: occurrence.dueDate,
        startsAt: null,
        endsAt: null,
        title: occurrence.task.title,
        summary: occurrence.task.note,
        status: occurrence.status,
        targetPath: `/tasks?date=${occurrence.dueDate}&taskId=${occurrence.taskId}`,
        metadata: {
          assigneeId: occurrence.assigneeId,
          assigneeName: occurrence.assignee?.name ?? null,
          recurrence: occurrence.task.recurrence,
          canManage: occurrence.canManageTask,
          canUpdate: occurrence.canUpdate,
        },
      })),
      ...mediaRows.map((entry) => ({
        id: `media:${entry.id}`,
        sourceId: entry.id,
        module: 'media' as const,
        date: entry.scheduledFor as string,
        startsAt: null,
        endsAt: null,
        title: entry.mediaTitle.title,
        summary: [
          entry.mediaTitle.type === 'movie' ? '电影' : '剧集',
          entry.mediaTitle.year ? String(entry.mediaTitle.year) : null,
          entry.note,
        ]
          .filter(Boolean)
          .join(' · '),
        status: entry.status,
        targetPath: `/media?mediaId=${entry.id}`,
        metadata: {
          mediaType: entry.mediaTitle.type,
          year: entry.mediaTitle.year,
        },
      })),
      ...visits.map((visit) => ({
        id: `visit:${visit.id}`,
        sourceId: visit.id,
        module: 'guest' as const,
        date: householdToday(timezone, visit.startsAt),
        startsAt: visit.startsAt.toISOString(),
        endsAt: visit.endsAt?.toISOString() ?? null,
        title: visit.title,
        summary: visit.guests.map((entry) => entry.guest.name).join('、') || '访客来访',
        status: visit.status,
        targetPath: `/guests?visitId=${visit.id}`,
        metadata: {
          hostMemberId: visit.hostMemberId,
          hostMemberName: visit.hostMember.name,
          guestCount: visit.guests.length,
        },
      })),
      ...maintenancePlans
        .filter((plan) => plan.asset.status === 'active')
        .map((plan) => ({
          id: `maintenance:${plan.id}`,
          sourceId: plan.id,
          module: 'maintenance' as const,
          date: plan.nextDueDate,
          startsAt: null,
          endsAt: null,
          title: `${plan.asset.name} · ${plan.title}`,
          summary: plan.note,
          status: 'scheduled' as const,
          targetPath: `/home-assets?assetId=${plan.assetId}&planId=${plan.id}`,
          metadata: {
            assetId: plan.assetId,
            assetName: plan.asset.name,
            frequencyDays: plan.frequencyDays,
          },
        })),
      ...travelPlans
        .filter((plan) => !plan.archivedAt)
        .map((plan) => {
          const activeItems = plan.items.filter((item) => !item.archivedAt);
          const completed = activeItems.filter(
            (item) => item.status === 'completed',
          ).length;
          return {
            id: `travel:${plan.id}`,
            sourceId: plan.id,
            module: 'travel' as const,
            date: plan.startDate,
            startsAt: null,
            endsAt: null,
            title: plan.title,
            summary: [
              plan.destination,
              plan.endDate === plan.startDate
                ? null
                : `${plan.startDate} 至 ${plan.endDate}`,
              `${completed}/${activeItems.length} 项完成`,
            ]
              .filter(Boolean)
              .join(' · '),
            status: plan.status,
            targetPath: `/travel?planId=${plan.id}`,
            metadata: {
              endDate: plan.endDate,
              destination: plan.destination,
              completedItems: completed,
              totalItems: activeItems.length,
            },
          };
        }),
    ];

    return rows.sort((left, right) => {
      const dateOrder = left.date.localeCompare(right.date);
      if (dateOrder) return dateOrder;
      if (left.module !== right.module) {
        const moduleOrder = {
          calendar: 0,
          guest: 1,
          travel: 2,
          maintenance: 3,
          task: 4,
          media: 5,
          menu: 6,
        };
        return moduleOrder[left.module] - moduleOrder[right.module];
      }
      if (left.module === 'menu' && right.module === 'menu') {
        return MEAL_ORDER[left.metadata.mealType] - MEAL_ORDER[right.metadata.mealType];
      }
      return (left.startsAt ?? '').localeCompare(right.startsAt ?? '');
    });
  }

  create(dto: CreateCalendarEventBody, user: JwtUser) {
    const input = normalizeEventInput(dto);
    return this.events.manager.transaction(async (manager) => {
      const repo = manager.getRepository(CalendarEvent);
      const saved = await repo.save(
        repo.create({ ...input, householdId: user.householdId, createdById: user.memberId }),
      );
      await recordActivity(manager, user, {
        module: 'calendar',
        action: 'calendar_event_created',
        summary: `${user.name} 添加了日程「${saved.title}」`,
        detail: saved.date,
        targetPath: `/schedule/calendar?date=${saved.date}&eventId=${saved.id}`,
        metadata: { eventId: saved.id, date: saved.date },
      });
      return saved;
    });
  }

  async update(id: string, dto: UpdateCalendarEventBody, user: JwtUser) {
    const event = await this.findOwnedEvent(id, user);
    if (!Object.keys(dto).length) throw new BadRequestException('至少需要修改一个字段');
    Object.assign(event, normalizeEventInput(dto, event));
    return this.events.manager.transaction(async (manager) => {
      const saved = await manager.getRepository(CalendarEvent).save(event);
      await recordActivity(manager, user, {
        module: 'calendar',
        action: 'calendar_event_updated',
        summary: `${user.name} 更新了日程「${saved.title}」`,
        detail: saved.date,
        targetPath: `/schedule/calendar?date=${saved.date}&eventId=${saved.id}`,
        metadata: { eventId: saved.id, date: saved.date },
      });
      return saved;
    });
  }

  async remove(id: string, user: JwtUser) {
    const event = await this.findOwnedEvent(id, user);
    await this.events.manager.transaction(async (manager) => {
      await manager.getRepository(CalendarEvent).remove(event);
      await recordActivity(manager, user, {
        module: 'calendar',
        action: 'calendar_event_removed',
        summary: `${user.name} 删除了日程「${event.title}」`,
        detail: event.date,
        targetPath: `/schedule/calendar?date=${event.date}`,
        metadata: { eventId: id, date: event.date },
      });
    });
    return { id, removed: true as const };
  }

  private async findOwnedEvent(id: string, user: JwtUser) {
    const event = await this.events.findOneBy({
      id,
      householdId: user.householdId,
    });
    if (!event) throw new NotFoundException('日历事件不存在');
    if (
      event.createdById !== user.memberId &&
      user.role !== 'owner' &&
      user.role !== 'admin'
    ) {
      throw new ForbiddenException('只能管理自己创建的日历事件');
    }
    return event;
  }
}
