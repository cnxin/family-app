import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { addDays } from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  Member,
  Notification,
  Reward,
  RewardRedemption,
  RewardRedemptionStatus,
} from '../entities';

export function mondayOf(today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, -((weekday + 6) % 7));
}

export async function restoreRewardStock(
  manager: EntityManager,
  rewardId: string,
  householdId: string,
) {
  const rewards = manager.getRepository(Reward);
  const reward = await rewards
    .createQueryBuilder('reward')
    .where('reward.id = :id', { id: rewardId })
    .andWhere('reward.householdId = :householdId', { householdId })
    .setLock('pessimistic_write')
    .getOne();
  if (reward && reward.stock !== null) {
    reward.stock += 1;
    await rewards.save(reward);
  }
}

export async function lockRedemption(
  manager: EntityManager,
  id: string,
  householdId: string,
) {
  const redemption = await manager
    .getRepository(RewardRedemption)
    .createQueryBuilder('redemption')
    .where('redemption.id = :id', { id })
    .andWhere('redemption.householdId = :householdId', { householdId })
    .setLock('pessimistic_write')
    .getOne();
  if (!redemption) throw new NotFoundException('兑换记录不存在');
  redemption.member = await manager.getRepository(Member).findOneByOrFail({
    id: redemption.memberId,
    householdId,
  });
  return redemption;
}

export function notifyRedemption(
  manager: EntityManager,
  redemption: RewardRedemption,
  actor: JwtUser,
) {
  const labels: Record<RewardRedemptionStatus, string> = {
    pending: '等待确认',
    approved: '已确认',
    rejected: '未通过，积分已退回',
    cancelled: '已取消',
    reversed: '已撤销，积分已退回',
  };
  const repository = manager.getRepository(Notification);
  return repository.save(
    repository.create({
      householdId: actor.householdId,
      recipientId: redemption.memberId,
      module: 'points',
      type: `redemption_${redemption.status}`,
      sourceId: redemption.id,
      title: `兑换「${redemption.rewardName}」${labels[redemption.status]}`.slice(0, 160),
      body: `${redemption.cost} 积分`,
      targetPath: `/points?redemptionId=${redemption.id}`,
    }),
  );
}
