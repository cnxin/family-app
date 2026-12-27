import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type {
  HouseholdTask,
  PointsLedger,
  Reward,
  RewardRedemption,
  RewardRedemptionStatus,
} from '@family/contracts';
import {
  shiftDays,
  useCancelRedemption,
  useDecideRedemption,
  useDecideTaskPointsApproval,
  usePointsAccounts,
  usePointsLedger,
  useRedeemReward,
  useReversePointsLedger,
  useReverseRedemption,
  useRewardRedemptions,
  useRewards,
  useTaskPointsApprovals,
  useTaskRange,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { useHouseholdToday } from '../lib/use-household-today';
import { pushToast } from '../lib/toast';
import { AdjustmentForm, RewardForm } from '../components/reward-form';
import { PointsAskDialog, type PointsAsk } from '../components/points-ask-dialog';
import { PointsTaskForm } from '../components/points-task-form';
import { PointsTasksSection } from '../components/points-tasks';
import {
  BalanceBand,
  LedgerList,
  RedemptionList,
  RewardGrid,
} from '../components/points-lists';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, Page, Panel, Segmented } from '../components/ui';

type Mode = 'rewards' | 'tasks' | 'redemptions' | 'ledger';
type RedemptionFilter = 'all' | RewardRedemptionStatus;

const NO_REWARDS: Reward[] = [];
const NO_REDEMPTIONS: RewardRedemption[] = [];
const NO_LEDGER: PointsLedger[] = [];

export function PointsPage() {
  const { session } = useAuth();
  const today = useHouseholdToday();
  const tomorrow = shiftDays(today, 1);
  const manager = session?.member.role !== 'member';
  const meId = session?.member.id;

  const accounts = usePointsAccounts();
  const rewards = useRewards(manager);
  const redemptions = useRewardRedemptions();
  const taskApprovals = useTaskPointsApprovals();
  const taskRange = useTaskRange(today, shiftDays(today, 13));
  const ledger = usePointsLedger();
  const redeem = useRedeemReward();
  const decide = useDecideRedemption();
  const decideTaskApproval = useDecideTaskPointsApproval();
  const cancel = useCancelRedemption();
  const reverseRedemption = useReverseRedemption();
  const reverseLedger = useReversePointsLedger();

  const [params, setParams] = useSearchParams();
  const focusedId = params.get('redemptionId');
  const focusedTaskApprovalId = params.get('taskApprovalId');
  const requestedTab = params.get('tab');
  const validTab =
    requestedTab === 'rewards' ||
    requestedTab === 'tasks' ||
    requestedTab === 'redemptions' ||
    requestedTab === 'ledger'
      ? requestedTab
      : null;
  const [mode, setMode] = useState<Mode>(
    validTab ?? (focusedTaskApprovalId ? 'tasks' : focusedId ? 'redemptions' : 'rewards'),
  );
  const [filter, setFilter] = useState<RedemptionFilter>('all');
  const [rewardForm, setRewardForm] = useState<Reward | 'new' | null>(null);
  const [taskForm, setTaskForm] = useState<HouseholdTask | 'new' | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [ask, setAsk] = useState<PointsAsk | null>(null);
  const [consumed, setConsumed] = useState<string | null>(null);

  // ⌘K、通知或留意卡带 ?tab= / ?redemptionId= / ?taskApprovalId= 过来，直接切到对应标签页
  const focusToken = validTab
    ? `tab:${validTab}`
    : focusedTaskApprovalId
      ? `task:${focusedTaskApprovalId}`
      : focusedId
        ? `redemption:${focusedId}`
        : null;
  if (focusToken && consumed !== focusToken) {
    setConsumed(focusToken);
    setMode(validTab ?? (focusedTaskApprovalId ? 'tasks' : 'redemptions'));
  }

  useEffect(() => {
    if (!params.has('tab')) return;
    const next = new URLSearchParams(params);
    next.delete('tab');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const accountRows = accounts.data ?? [];
  const balance = accountRows.find((one) => one.memberId === meId)?.balance ?? 0;
  const rewardRows = rewards.data ?? NO_REWARDS;
  const redemptionRows = redemptions.data ?? NO_REDEMPTIONS;
  const taskApprovalRows = taskApprovals.data ?? [];
  const pendingCount = redemptionRows.filter((one) => one.status === 'pending').length;
  const pendingTaskCount = taskApprovalRows.filter((one) => one.status === 'pending').length;
  const visibleRedemptions = useMemo(
    () => (filter === 'all' ? redemptionRows : redemptionRows.filter((one) => one.status === filter)),
    [redemptionRows, filter],
  );

  const busy =
    redeem.isPending ||
    decide.isPending ||
    decideTaskApproval.isPending ||
    cancel.isPending ||
    reverseRedemption.isPending ||
    reverseLedger.isPending;

  function confirm(note: string | null) {
    if (!ask) return;
    const done = (text: string) => () => {
      setAsk(null);
      pushToast(text, undefined, 'success');
    };
    if (ask.kind === 'redeem') {
      redeem.mutate(
        { rewardId: ask.reward.id, note },
        { onSuccess: done(`已申请兑换「${ask.reward.name}」，等确认`) },
      );
    } else if (ask.kind === 'approve' || ask.kind === 'reject') {
      decide.mutate(
        { id: ask.redemption.id, decision: ask.kind === 'approve' ? 'approve' : 'reject', note },
        { onSuccess: done(ask.kind === 'approve' ? '兑换已确认' : '已拒绝并退回积分') },
      );
    } else if (ask.kind === 'approve-task' || ask.kind === 'reject-task') {
      decideTaskApproval.mutate(
        {
          id: ask.approval.id,
          decision: ask.kind === 'approve-task' ? 'approve' : 'reject',
          note,
        },
        {
          onSuccess: done(
            ask.kind === 'approve-task'
              ? `已发放 +${ask.approval.rewardPoints} 分`
              : '已退回任务，成员重做后可再次打卡',
          ),
        },
      );
    } else if (ask.kind === 'cancel') {
      cancel.mutate({ id: ask.redemption.id, note }, { onSuccess: done('兑换已取消，积分退回') });
    } else if (ask.kind === 'reverse-redemption') {
      reverseRedemption.mutate(
        { id: ask.redemption.id, note },
        { onSuccess: done('兑换已撤销，积分退回') },
      );
    } else if (ask.kind === 'reverse-ledger') {
      reverseLedger.mutate({ id: ask.entry.id, note }, { onSuccess: done('已写入反向流水') });
    }
  }

  const activeQuery =
    mode === 'rewards'
      ? rewards
      : mode === 'tasks'
        ? taskRange
        : mode === 'redemptions'
          ? redemptions
          : ledger;

  return (
    <Page
      title="积分奖励"
      subtitle="家庭贡献、兑换和审批都记在这儿"
      actions={
        manager ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="outline"
              className="h-9 rounded-full px-3.5 text-[13px]"
              disabled={!accountRows.length}
              onClick={() => setAdjustOpen(true)}
            >
              调整积分
            </Button>
            <Button
              variant="outline"
              className="h-9 rounded-full px-3.5 text-[13px]"
              onClick={() => setTaskForm('new')}
            >
              + 新增积分任务
            </Button>
            <Button className="h-9 rounded-full px-3.5 text-[13px]" onClick={() => setRewardForm('new')}>
              + 新增奖励
            </Button>
          </div>
        ) : undefined
      }
      toolbar={
        <div className="flex flex-col gap-3">
          <BalanceBand
            accounts={accountRows}
            meId={meId}
            loading={accounts.isPending || (accounts.isError && accounts.data === undefined)}
          />
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'rewards', label: '家庭奖励' },
              {
                value: 'tasks',
                label: `积分任务${pendingTaskCount ? ` ${pendingTaskCount}` : ''}`,
              },
              {
                value: 'redemptions',
                label: `${manager ? '兑换审批' : '我的兑换'}${pendingCount ? ` ${pendingCount}` : ''}`,
              },
              { value: 'ledger', label: '积分流水' },
            ]}
          />
        </div>
      }
    >
      <Panel className="bg-muted/20 p-3.5">
        <QueryFrame query={activeQuery} skeleton={<ListSkeleton rows={4} />}>
          {mode === 'rewards' ? (
          <RewardGrid
            rewards={rewardRows}
            balance={balance}
            manager={manager}
            onRedeem={(reward) => setAsk({ kind: 'redeem', reward })}
            onEdit={(reward) => setRewardForm(reward)}
          />
        ) : mode === 'tasks' ? (
          <PointsTasksSection
            occurrences={taskRange.data ?? []}
            approvals={taskApprovalRows}
            today={today}
            tomorrow={tomorrow}
            manager={manager}
            member={session?.member}
            focusedApprovalId={focusedTaskApprovalId}
            onEditTask={(task) => setTaskForm(task)}
            onApprove={(approval) => setAsk({ kind: 'approve-task', approval })}
            onReject={(approval) => setAsk({ kind: 'reject-task', approval })}
          />
        ) : mode === 'redemptions' ? (
          <div className="flex flex-col gap-3">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all' as const, label: '全部' },
                { value: 'pending' as const, label: '待确认' },
                { value: 'approved' as const, label: '已确认' },
              ]}
            />
            <RedemptionList
              redemptions={visibleRedemptions}
              focusedId={focusedId}
              manager={manager}
              meId={meId}
              onApprove={(redemption) => setAsk({ kind: 'approve', redemption })}
              onReject={(redemption) => setAsk({ kind: 'reject', redemption })}
              onCancel={(redemption) => setAsk({ kind: 'cancel', redemption })}
              onReverse={(redemption) => setAsk({ kind: 'reverse-redemption', redemption })}
            />
          </div>
        ) : (
          <LedgerList
            ledger={ledger.data ?? NO_LEDGER}
            manager={manager}
            onReverse={(entry) => setAsk({ kind: 'reverse-ledger', entry })}
          />
        )}
        </QueryFrame>
      </Panel>

      {rewardForm ? (
        <RewardForm
          key={rewardForm === 'new' ? 'new' : rewardForm.id}
          editing={rewardForm === 'new' ? null : rewardForm}
          onClose={() => setRewardForm(null)}
        />
      ) : null}

      {taskForm ? (
        <PointsTaskForm
          key={taskForm === 'new' ? 'new-task' : taskForm.id}
          editing={taskForm === 'new' ? null : taskForm}
          onClose={() => setTaskForm(null)}
        />
      ) : null}

      {adjustOpen ? (
        <AdjustmentForm accounts={accountRows} onClose={() => setAdjustOpen(false)} />
      ) : null}

      {ask ? (
        <PointsAskDialog
          ask={ask}
          accounts={accountRows}
          myBalance={balance}
          busy={busy}
          onClose={() => setAsk(null)}
          onConfirm={confirm}
        />
      ) : null}
    </Page>
  );
}
