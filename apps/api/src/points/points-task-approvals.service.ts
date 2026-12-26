import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { recordActivity } from '../activities/activity-log';
import { JwtUser } from '../auth/jwt.guard';
import {
  type DecideTaskPointsApprovalBody,
  type TaskPointsApprovalQuery,
} from '@family/contracts';
import {
  HouseholdTaskInstance,
  Member,
  Notification,
  TaskPointsApproval,
} from '../entities';
import { isHouseholdManager, normalizedText } from '@family/shared';
import { applyDelta, lockIdempotency } from './points.ledger';

async function lockTaskApproval(
  manager: EntityManager,
  id: string,
  householdId: string,
) {
  const approval = await manager
    .getRepository(TaskPointsApproval)
    .createQueryBuilder('approval')
    .where('approval.id = :id', { id })
    .andWhere('approval.householdId = :householdId', { householdId })
    .setLock('pessimistic_write')
    .getOne();
  if (!approval) throw new NotFoundException('任务积分审批记录不存在');
  approval.member = await manager.getRepository(Member).findOneByOrFail({
    id: approval.memberId,
    householdId,
  });
  return approval;
}

/** 任务积分审批：列出待确认与历史记录、管理员确认发放或退回重做。 */
@Injectable()
export class PointsTaskApprovalsService {
  constructor(
    @InjectRepository(TaskPointsApproval)
    private readonly approvals: Repository<TaskPointsApproval>,
    private readonly dataSource: DataSource,
  ) {}

  listApprovals(query: TaskPointsApprovalQuery, user: JwtUser) {
    const memberId = isHouseholdManager(user) ? query.memberId : user.memberId;
    return this.approvals.find({
      where: {
        householdId: user.householdId,
        ...(memberId ? { memberId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      order: { createdAt: 'DESC' },
      take: 200,
    });
  }

  async decide(id: string, dto: DecideTaskPointsApprovalBody, user: JwtUser) {
    const resultId = await this.dataSource.transaction(async (manager) => {
      await lockIdempotency(
        manager,
        user.householdId,
        `task-approval-resolution:${dto.idempotencyKey}`,
      );
      const repository = manager.getRepository(TaskPointsApproval);
      const approval = await lockTaskApproval(manager, id, user.householdId);
      if (approval.resolutionIdempotencyKey === dto.idempotencyKey) {
        const sameDecision =
          (dto.decision === 'approve' && approval.status === 'approved') ||
          (dto.decision === 'reject' && approval.status === 'rejected');
        if (!sameDecision) throw new ConflictException('幂等键对应的处理结果不一致');
        return approval.id;
      }
      if (approval.status !== 'pending') {
        throw new ConflictException('这笔任务积分已处理，不能重复审批');
      }

      const instance = await manager
        .getRepository(HouseholdTaskInstance)
        .createQueryBuilder('instance')
        .where('instance.id = :id', { id: approval.instanceId })
        .andWhere('instance.householdId = :householdId', {
          householdId: user.householdId,
        })
        .setLock('pessimistic_write')
        .getOne();
      if (!instance || instance.status !== 'done') {
        throw new ConflictException('该任务已恢复为未完成，无需再审批');
      }

      const note = normalizedText(dto.note);
      const notifications = manager.getRepository(Notification);

      if (dto.decision === 'approve') {
        const credit = await applyDelta(manager, {
          householdId: user.householdId,
          memberId: approval.memberId,
          delta: approval.rewardPoints,
          type: 'award',
          actor: user,
          sourceType: 'task',
          sourceId: `${approval.taskId}:${approval.dueDate}`,
          idempotencyKey: `task-approval:${approval.id}:approve:${dto.idempotencyKey}`,
          note: note ?? `完成任务「${approval.taskTitle}」`,
        });
        approval.status = 'approved';
        approval.creditLedgerId = credit.entry.id;
        approval.handledById = user.memberId;
        approval.handledAt = new Date();
        approval.decisionNote = note;
        approval.resolutionIdempotencyKey = dto.idempotencyKey;
        await repository.save(approval);

        instance.pointsLedgerId = credit.entry.id;
        instance.pointsApprovalStatus = 'approved';
        await manager.getRepository(HouseholdTaskInstance).save(instance);

        await notifications.save(
          notifications.create({
            householdId: user.householdId,
            recipientId: approval.memberId,
            module: 'points',
            type: 'task_points_approved',
            sourceId: approval.id,
            title: `任务「${approval.taskTitle}」已发放 ${approval.rewardPoints} 积分`.slice(0, 160),
            body: note ?? `+${approval.rewardPoints} 积分`,
            targetPath: `/house/points?taskApprovalId=${approval.id}`,
          }),
        );
        await recordActivity(manager, user, {
          module: 'points',
          action: 'task_points_awarded',
          summary: `${user.name}确认了 ${approval.member.name} 完成「${approval.taskTitle}」，发放 ${approval.rewardPoints} 积分`,
          detail: note,
          subjectMemberId: approval.memberId,
          targetPath: `/house/points?taskApprovalId=${approval.id}`,
          metadata: {
            taskId: approval.taskId,
            approvalId: approval.id,
            ledgerId: credit.entry.id,
          },
        });
      } else {
        approval.status = 'rejected';
        approval.handledById = user.memberId;
        approval.handledAt = new Date();
        approval.decisionNote = note;
        approval.resolutionIdempotencyKey = dto.idempotencyKey;
        await repository.save(approval);

        instance.status = 'pending';
        instance.resolvedAt = null;
        instance.resolvedById = null;
        instance.pointsLedgerId = null;
        instance.pointsApprovalStatus = 'rejected';
        instance.proofImageUrl = null;
        await manager.getRepository(HouseholdTaskInstance).save(instance);

        await notifications.save(
          notifications.create({
            householdId: user.householdId,
            recipientId: approval.memberId,
            module: 'points',
            type: 'task_points_rejected',
            sourceId: approval.id,
            title: `任务「${approval.taskTitle}」积分未通过，已退回待办`.slice(0, 160),
            body: note ?? '完成后可重新打卡提交',
            targetPath: `/house/points?taskApprovalId=${approval.id}`,
          }),
        );
        await recordActivity(manager, user, {
          module: 'points',
          action: 'task_points_rejected',
          summary: `${user.name}退回了 ${approval.member.name} 的任务「${approval.taskTitle}」`,
          detail: note,
          subjectMemberId: approval.memberId,
          targetPath: `/house/points?taskApprovalId=${approval.id}`,
          metadata: { taskId: approval.taskId, approvalId: approval.id },
        });
      }
      return approval.id;
    });

    const saved = await this.approvals.findOneBy({
      id: resultId,
      householdId: user.householdId,
    });
    if (!saved) throw new NotFoundException('任务积分审批记录不存在');
    return saved;
  }
}
