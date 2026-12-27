import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PointsFacade } from '@family/contracts';
import {
  addDays,
  householdToday,
  normalizedText,
  startOfHouseholdDay,
} from '@family/shared';
import { DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import type { JwtUser } from '../auth/jwt.guard';
import {
  Household,
  Member,
  PointsAccount,
  PointsLedger,
  Reward,
  RewardRedemption,
  TaskPointsApproval,
} from '../entities';
import { fromPluginTransaction } from '../system/plugin-facades.registry';
import type { PointsRedemptionsService } from './points-redemptions.service';

/** 家庭时区里这一周的周一（YYYY-MM-DD）。 */
function mondayOf(today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, -((weekday + 6) % 7));
}

async function resolveActiveReward(
  source: DataSource | EntityManager,
  householdId: string,
  input: { rewardId?: string; rewardName?: string },
): Promise<Reward> {
  const repo = source.getRepository(Reward);
  if (input.rewardId) {
    const byId = await repo.findOneBy({
      id: input.rewardId,
      householdId,
      isActive: true,
    });
    if (!byId) throw new NotFoundException('可兑换奖励不存在或已下架');
    return byId;
  }
  const query = input.rewardName?.trim().toLocaleLowerCase('zh-CN');
  if (!query) throw new BadRequestException('请指定要兑换的奖励');
  const active = await repo.find({
    where: { householdId, isActive: true },
    order: { cost: 'ASC', createdAt: 'ASC' },
  });
  const norm = (value: string) => value.trim().toLocaleLowerCase('zh-CN');
  const exact = active.filter((one) => norm(one.name) === query);
  if (exact.length === 1) return exact[0]!;
  const partial = active.filter(
    (one) => norm(one.name).includes(query) || query.includes(norm(one.name)),
  );
  if (partial.length === 1) return partial[0]!;
  if (partial.length > 1) {
    throw new BadRequestException(
      `匹配到多个奖励（${partial.map((one) => one.name).join('、')}），请说更具体的名字`,
    );
  }
  throw new NotFoundException(`没有找到上架奖励「${input.rewardName?.trim()}」`);
}

/**
 * 积分门面的实现（J4 第四批 + 兑换提案闭环），PointsModule 启动时注册。
 */
export function pointsFacade(
  db: DataSource,
  redemptions: PointsRedemptionsService,
): PointsFacade {
  return {
    async summary(memberId, actor) {
      const household = await db
        .getRepository(Household)
        .findOneByOrFail({ id: actor.householdId });
      const weekStart = mondayOf(householdToday(household.timezone));
      const since = startOfHouseholdDay(household.timezone, weekStart);
      const members = await db.getRepository(Member).find({
        where: {
          householdId: actor.householdId,
          ...(memberId ? { id: memberId } : {}),
        },
        order: { createdAt: 'ASC' },
      });
      const active = members.filter((member) => !member.disabledAt);
      const ids = active.map((member) => member.id);
      const [accounts, actorAccount, activeRewards, actorWeekRedemptions] =
        await Promise.all([
          ids.length
            ? db
                .getRepository(PointsAccount)
                .find({ where: { householdId: actor.householdId, memberId: In(ids) } })
            : Promise.resolve([]),
          db
            .getRepository(PointsAccount)
            .findOneBy({ householdId: actor.householdId, memberId: actor.memberId }),
          db.getRepository(Reward).find({
            where: { householdId: actor.householdId, isActive: true },
            order: { cost: 'ASC', createdAt: 'ASC' },
          }),
          db.getRepository(RewardRedemption).find({
            where: {
              householdId: actor.householdId,
              memberId: actor.memberId,
              status: In(['pending', 'approved']),
              createdAt: MoreThanOrEqual(since),
            },
          }),
        ]);
      const earned: { memberId: string; earned: string }[] = ids.length
        ? await db
            .getRepository(PointsLedger)
            .createQueryBuilder('ledger')
            .select('ledger.memberId', 'memberId')
            .addSelect('COALESCE(SUM(ledger.delta), 0)', 'earned')
            .where('ledger.householdId = :householdId', {
              householdId: actor.householdId,
            })
            .andWhere('ledger.memberId IN (:...ids)', { ids })
            .andWhere("ledger.type IN ('award', 'adjustment')")
            .andWhere('ledger.delta > 0')
            .andWhere('ledger.createdAt >= :since', { since })
            .groupBy('ledger.memberId')
            .getRawMany()
        : [];
      const balance = new Map(
        accounts.map((account) => [account.memberId, Number(account.balance)]),
      );
      const actorBalance = Number(actorAccount?.balance ?? 0);
      const week = new Map(
        earned.map((row) => [row.memberId, Number(row.earned)]),
      );
      const usedCountByReward = new Map<string, number>();
      for (const item of actorWeekRedemptions) {
        if (!item.rewardId) continue;
        usedCountByReward.set(
          item.rewardId,
          (usedCountByReward.get(item.rewardId) ?? 0) + 1,
        );
      }
      const pending = ids.length
        ? await db.getRepository(RewardRedemption).find({
            where: {
              householdId: actor.householdId,
              status: 'pending',
              memberId: In(ids),
            },
            relations: { member: true },
            order: { createdAt: 'ASC' },
            take: 20,
          })
        : [];
      const pendingTasks = ids.length
        ? await db.getRepository(TaskPointsApproval).find({
            where: {
              householdId: actor.householdId,
              status: 'pending',
              memberId: In(ids),
            },
            relations: { member: true },
            order: { createdAt: 'ASC' },
            take: 20,
          })
        : [];
      return {
        weekStart,
        members: active
          .map((member) => ({
            memberId: member.id,
            name: member.name,
            balance: balance.get(member.id) ?? 0,
            earnedThisWeek: week.get(member.id) ?? 0,
          }))
          .sort((left, right) => right.balance - left.balance),
        pendingRedemptions: pending.map((redemption) => ({
          id: redemption.id,
          memberId: redemption.memberId,
          memberName: redemption.member?.name ?? '',
          rewardName: redemption.rewardName,
          cost: Number(redemption.cost),
          requestedAt: redemption.createdAt.toISOString(),
        })),
        pendingTaskApprovals: pendingTasks.map((approval) => ({
          id: approval.id,
          memberId: approval.memberId,
          memberName: approval.member?.name ?? '',
          taskTitle: approval.taskTitle,
          rewardPoints: Number(approval.rewardPoints),
          dueDate: approval.dueDate,
          submittedAt: approval.createdAt.toISOString(),
        })),
        availableRewards: activeRewards.map((reward) => {
          const cost = Number(reward.cost);
          const used = usedCountByReward.get(reward.id) ?? 0;
          const remainingThisWeek =
            reward.weeklyLimitPerMember !== null
              ? Math.max(0, reward.weeklyLimitPerMember - used)
              : null;
          const hasStock = reward.stock === null || reward.stock > 0;
          const underLimit =
            remainingThisWeek === null || remainingThisWeek > 0;
          return {
            id: reward.id,
            name: reward.name,
            description: reward.description,
            cost,
            stock: reward.stock,
            weeklyLimitPerMember: reward.weeklyLimitPerMember,
            remainingThisWeekForActor: remainingThisWeek,
            canActorRedeem: actorBalance >= cost && hasStock && underLimit,
          };
        }),
      };
    },

    async previewRedemption(input, actor) {
      const reward = await resolveActiveReward(db, actor.householdId, input);
      const cost = Number(reward.cost);
      if (reward.stock !== null && reward.stock <= 0) {
        throw new BadRequestException(`「${reward.name}」库存已兑完`);
      }
      const household = await db
        .getRepository(Household)
        .findOneByOrFail({ id: actor.householdId });
      if (reward.weeklyLimitPerMember !== null) {
        const since = startOfHouseholdDay(
          household.timezone,
          mondayOf(householdToday(household.timezone)),
        );
        const usedThisWeek = await db.getRepository(RewardRedemption).count({
          where: {
            householdId: actor.householdId,
            rewardId: reward.id,
            memberId: actor.memberId,
            status: In(['pending', 'approved']),
            createdAt: MoreThanOrEqual(since),
          },
        });
        if (usedThisWeek >= reward.weeklyLimitPerMember) {
          throw new BadRequestException(
            `「${reward.name}」每人每周最多兑换 ${reward.weeklyLimitPerMember} 次`,
          );
        }
      }
      const account = await db.getRepository(PointsAccount).findOneBy({
        householdId: actor.householdId,
        memberId: actor.memberId,
      });
      const currentBalance = Number(account?.balance ?? 0);
      if (currentBalance < cost) {
        throw new BadRequestException(
          `当前积分余额不足（需要 ${cost} 分，当前可用 ${currentBalance} 分）`,
        );
      }
      return {
        rewardId: reward.id,
        rewardName: reward.name,
        cost,
        currentBalance,
        afterBalance: currentBalance - cost,
        stockRemaining: reward.stock !== null ? reward.stock - 1 : null,
        note: normalizedText(input.note ?? undefined),
      };
    },

    async redeemForAgent(tx, input, actor) {
      const manager = fromPluginTransaction(tx);
      const reward = await resolveActiveReward(manager, actor.householdId, input);
      const id = await redemptions.redeemWithinTransaction(
        manager,
        reward.id,
        {
          idempotencyKey: input.idempotencyKey,
          ...(input.note ? { note: input.note } : {}),
        },
        actor as JwtUser,
      );
      return { id };
    },
  };
}
