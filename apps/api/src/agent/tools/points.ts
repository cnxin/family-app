import { z } from 'zod';
import { defineTool, requireHouseholdMember, type AgentToolDeps } from './context';

/** J4 第四批 + 奖励目录与确认式兑换提案。 */
export const getPointsSummaryTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'get_points_summary',
    description:
      '读取家庭积分：每个成员的积分余额、本周（周一起）获得的积分、还在等审批的奖励兑换与任务积分，以及当前上架可兑换的家庭奖励目录（含所需积分、剩余库存与当前成员本周剩余可兑次数）；memberId 只看这个成员。回答积分多少、能换什么奖励，或发起兑换提案前调用本工具。',
    kind: 'read',
    schema: z.object({
      memberId: z.string().uuid().optional(),
    }),
    async execute({ user }, input) {
      const memberId = typeof input.memberId === 'string' ? input.memberId : null;
      if (memberId) await requireHouseholdMember(deps, memberId, user);
      const summary = await deps.facades.get('points').summary(memberId, user);
      return {
        weekStart: summary.weekStart,
        members: summary.members.map((member) => ({
          name: member.name,
          balance: member.balance,
          earnedThisWeek: member.earnedThisWeek,
        })),
        pendingRedemptions: summary.pendingRedemptions.map((redemption) => ({
          member: redemption.memberName,
          reward: redemption.rewardName,
          cost: redemption.cost,
          requestedAt: redemption.requestedAt,
        })),
        pendingTaskApprovals: (summary.pendingTaskApprovals ?? []).map((approval) => ({
          member: approval.memberName,
          task: approval.taskTitle,
          rewardPoints: approval.rewardPoints,
          dueDate: approval.dueDate,
          submittedAt: approval.submittedAt,
        })),
        availableRewards: (summary.availableRewards ?? []).map((reward) => ({
          id: reward.id,
          name: reward.name,
          description: reward.description,
          cost: reward.cost,
          stock: reward.stock,
          weeklyLimitPerMember: reward.weeklyLimitPerMember,
          remainingThisWeekForActor: reward.remainingThisWeekForActor,
          canActorRedeem: reward.canActorRedeem,
        })),
        targetPath: '/house/points',
      };
    },
  });

export const proposeRewardRedemptionTool = (deps: AgentToolDeps) =>
  defineTool({
    name: 'propose_reward_redemption',
    description:
      '为当前登录成员生成一条待确认的家庭积分奖励兑换提案。可传 rewardId（推荐先调用 get_points_summary 获取）或上架奖励名称 rewardName；提案创建时会校验奖励库存、每周限兑次数与成员当前积分余额，成员在应用内确认后才真正扣分并提交兑换单。本工具必须单独调用并独立确认，不能放进 propose_plan。',
    kind: 'propose',
    schema: z.object({
      rewardId: z.string().uuid().optional(),
      rewardName: z.string().min(1).max(120).optional(),
      note: z.string().max(240).nullable().optional(),
    }),
    async execute(ctx, input) {
      const presented = await deps.proposals.createFromRun(
        'propose_reward_redemption',
        input,
        ctx.run,
        ctx.user,
      );
      ctx.onProposal?.(presented);
      return ctx.receipt(presented.id);
    },
  });
