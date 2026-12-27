// 积分门面（J4 第四批）：实现在 apps/api/src/points/points.facade.ts，注册到 PluginFacadeRegistry。
// 消费方：小管家（读工具 get_points_summary、提案工具 propose_reward_redemption）。
import type { PluginActor, PluginTransaction } from './kernel';

export interface PointsMemberView {
  memberId: string;
  name: string;
  balance: number;
  /** 本周（家庭时区周一 0 点起）获得的：奖励与加分调整里为正的那些 */
  earnedThisWeek: number;
}

export interface PointsRedemptionView {
  id: string;
  memberId: string;
  memberName: string;
  rewardName: string;
  cost: number;
  /** ISO 时间 */
  requestedAt: string;
}

export interface PointsTaskApprovalView {
  id: string;
  memberId: string;
  memberName: string;
  taskTitle: string;
  rewardPoints: number;
  dueDate: string;
  /** ISO 时间 */
  submittedAt: string;
}

export interface PointsRewardCatalogView {
  id: string;
  name: string;
  description: string | null;
  cost: number;
  stock: number | null;
  weeklyLimitPerMember: number | null;
  /** 当前调用成员本周剩余可兑次数（无每周限额时为 null） */
  remainingThisWeekForActor: number | null;
  /** 当前调用成员积分余额、库存与本周限额是否均满足兑换条件 */
  canActorRedeem: boolean;
}

export interface PointsRedemptionPreview {
  rewardId: string;
  rewardName: string;
  cost: number;
  currentBalance: number;
  afterBalance: number;
  stockRemaining: number | null;
  note: string | null;
}

export interface PointsSummaryView {
  /** 本周从哪天算起（YYYY-MM-DD） */
  weekStart: string;
  members: PointsMemberView[];
  pendingRedemptions: PointsRedemptionView[];
  pendingTaskApprovals: PointsTaskApprovalView[];
  availableRewards?: PointsRewardCatalogView[];
}

export interface PointsFacade {
  /** 只读：各成员余额（还没开户的按 0，不建账户）、本周获得、待审批的兑换与任务积分、可兑换奖励目录；memberId 给了只看这个人。 */
  summary(memberId: string | null, actor: PluginActor): Promise<PointsSummaryView>;
  /** 预览并校验奖励兑换提案（支持按 rewardId 或唯一匹配的 rewardName 解析上架奖励，校验库存、每周上限与成员当前余额）。 */
  previewRedemption(
    input: { rewardId?: string; rewardName?: string; note?: string | null },
    actor: PluginActor,
  ): Promise<PointsRedemptionPreview>;
  /** 小管家确认兑换提案后在事务内扣减积分并生成待确认兑换单（与 POST /rewards/:id/redeem 同源逻辑）。 */
  redeemForAgent(
    tx: PluginTransaction,
    input: { rewardId: string; note?: string | null; idempotencyKey: string },
    actor: PluginActor,
  ): Promise<{ id: string }>;
}
