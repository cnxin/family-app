import { useMemo, useState } from 'react';
import type {
  HouseholdTask,
  MemberProfile,
  TaskOccurrence,
  TaskPointsApproval,
  TaskPointsApprovalStatus,
  TaskRecurrence,
} from '@family/contracts';
import { useUpdateOccurrence } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { avatarText } from '../lib/visuals';
import { timeLabel } from './points-lists';
import { TaskAssignee } from './task-assignee';
import { Button, Checkbox, EmptyState, SectionTitle } from './ui';

const APPROVAL_STATUS_LABEL: Record<TaskPointsApprovalStatus, string> = {
  pending: '待确认',
  approved: '已发放',
  rejected: '已退回',
  cancelled: '已取消',
  reversed: '已撤销',
};

const RECURRENCE_BADGE: Record<TaskRecurrence, string> = {
  once: '单次',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

function ApprovalBadge({ status }: { status: TaskPointsApprovalStatus }) {
  const tone =
    status === 'pending'
      ? 'bg-warm-soft text-warm'
      : status === 'approved'
        ? 'bg-accent-soft text-accent'
        : status === 'rejected'
          ? 'bg-danger/12 text-danger'
          : 'bg-muted text-ink-soft';
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {APPROVAL_STATUS_LABEL[status]}
    </span>
  );
}

function dueLabel(date: string, today: string, tomorrow: string) {
  if (date === today) return '今天';
  if (date === tomorrow) return '明天';
  return date.slice(5);
}

export function PointsTasksSection({
  occurrences,
  approvals,
  today,
  tomorrow,
  manager,
  member,
  focusedApprovalId,
  onEditTask,
  onApprove,
  onReject,
}: {
  occurrences: TaskOccurrence[];
  approvals: TaskPointsApproval[];
  today: string;
  tomorrow: string;
  manager: boolean;
  member: MemberProfile | undefined;
  focusedApprovalId: string | null;
  onEditTask: (task: HouseholdTask) => void;
  onApprove: (approval: TaskPointsApproval) => void;
  onReject: (approval: TaskPointsApproval) => void;
}) {
  const update = useUpdateOccurrence();
  const [showHistory, setShowHistory] = useState(Boolean(focusedApprovalId));

  const pointsOccurrences = useMemo(
    () => occurrences.filter((item) => item.task.rewardPoints > 0),
    [occurrences],
  );
  const pendingApprovals = useMemo(
    () => approvals.filter((one) => one.status === 'pending'),
    [approvals],
  );
  const hasHistory = approvals.length > pendingApprovals.length;
  const visibleApprovals = showHistory ? approvals : pendingApprovals;

  function toggleOccurrence(item: TaskOccurrence) {
    const nextStatus = item.status === 'done' ? 'pending' : 'done';
    update.mutate(
      {
        taskId: item.taskId,
        dueDate: item.dueDate,
        body: { status: nextStatus },
      },
      {
        onSuccess: (updated) => {
          if (nextStatus === 'done') {
            pushToast(
              updated.pointsAwarded
                ? `已完成「${item.task.title}」，+${item.task.rewardPoints} 分已到账`
                : `已打卡「${item.task.title}」，等管理员确认发放 +${item.task.rewardPoints} 分`,
              undefined,
              'success',
            );
          }
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {visibleApprovals.length > 0 || hasHistory ? (
        <section>
          <SectionTitle
            right={
              hasHistory ? (
                <button
                  type="button"
                  onClick={() => setShowHistory((value) => !value)}
                  className="text-[12px] font-medium text-accent hover:underline"
                >
                  {showHistory ? '只看待确认' : `查看审批记录（${approvals.length}）`}
                </button>
              ) : undefined
            }
          >
            {manager
              ? `任务积分确认${pendingApprovals.length ? `（${pendingApprovals.length} 待确认）` : ''}`
              : '我的任务积分进度'}
          </SectionTitle>
          {visibleApprovals.length === 0 ? (
            <div className="surface-card rounded-card border border-border bg-surface px-4 py-3 text-[13px] text-ink-soft">
              当前没有待确认的任务积分。
            </div>
          ) : (
            <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
              {visibleApprovals.map((one, index) => (
                <div
                  key={one.id}
                  className={
                    'flex items-start gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/35 ' +
                    (index ? 'border-t border-border/80 ' : '') +
                    (one.id === focusedApprovalId ? 'bg-accent-soft/40' : '')
                  }
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-warm-soft text-[12px] font-bold tabular-nums text-warm">
                    +{one.rewardPoints}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-[14px] font-medium">{one.taskTitle}</span>
                      <ApprovalBadge status={one.status} />
                    </div>
                    <p className="mt-0.5 text-[12px] text-ink-soft">
                      {avatarText(one.member.avatarEmoji)} {one.member.name} · 任务日 {one.dueDate} ·{' '}
                      {timeLabel(one.createdAt)}
                      {one.handledBy ? ` · ${one.handledBy.name}处理` : ''}
                    </p>
                    {one.decisionNote ? (
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-soft">{one.decisionNote}</p>
                    ) : null}
                  </div>
                  {manager && one.status === 'pending' ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        className="h-8 rounded-full px-2.5 text-[13px] text-accent hover:bg-accent-soft"
                        aria-label={`确认发放${one.taskTitle}积分`}
                        onClick={() => onApprove(one)}
                      >
                        确认发分
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-8 rounded-full px-2.5 text-[13px] text-danger"
                        aria-label={`退回${one.taskTitle}积分`}
                        onClick={() => onReject(one)}
                      >
                        退回
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section>
        <SectionTitle
          right={
            <span className="text-[11.5px] font-medium text-ink-soft">
              未来两周共 {pointsOccurrences.length} 项
            </span>
          }
        >
          可做积分任务
        </SectionTitle>
        {!pointsOccurrences.length ? (
          <EmptyState
            emoji="🌟"
            title="还没有积分任务"
            hint={
              manager
                ? '点右上角「+ 新增积分任务」，比如洗碗 +10 分、倒垃圾 +5 分'
                : '等管理员发布带积分的任务，认领打卡就能攒积分'
            }
          />
        ) : (
          <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
            {pointsOccurrences.map((item, index) => {
              const pts = item.task.rewardPoints;
              const badgeTone = item.pointsAwarded
                ? 'bg-accent-soft text-accent'
                : item.status === 'done' && item.pointsApprovalStatus === 'pending'
                  ? 'bg-warm-soft text-warm'
                  : item.pointsApprovalStatus === 'rejected' && item.status === 'pending'
                    ? 'bg-danger/12 text-danger'
                    : 'bg-warm-soft/85 text-warm';
              const badgeText = item.pointsAwarded
                ? `已发 +${pts} 分`
                : item.status === 'done' && item.pointsApprovalStatus === 'pending'
                  ? `待确认 +${pts} 分`
                  : item.pointsApprovalStatus === 'rejected' && item.status === 'pending'
                    ? `退回重做 +${pts} 分`
                    : `+${pts} 分`;

              return (
                <div
                  key={item.id}
                  className={
                    'flex min-h-[56px] items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/30 ' +
                    (index ? 'border-t border-border/75' : '')
                  }
                >
                  <Checkbox
                    label={`打卡${item.task.title}`}
                    checked={item.status === 'done'}
                    disabled={!item.canUpdate || update.isPending}
                    onChange={() => toggleOccurrence(item)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={
                          'truncate text-[14.5px] font-medium ' +
                          (item.status === 'done' ? 'font-normal text-ink-soft line-through' : 'text-ink')
                        }
                      >
                        {item.task.title}
                      </span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-ink-soft">
                        {dueLabel(item.dueDate, today, tomorrow)} · {RECURRENCE_BADGE[item.task.recurrence]}
                      </span>
                    </div>
                    {item.task.note ? (
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-soft">{item.task.note}</p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums ${badgeTone}`}
                  >
                    {badgeText}
                  </span>
                  {member ? <TaskAssignee item={item} member={member} /> : null}
                  {manager ? (
                    <Button
                      variant="ghost"
                      className="h-8 shrink-0 rounded-full px-2 text-[12.5px] text-ink-soft"
                      aria-label={`编辑积分任务${item.task.title}`}
                      onClick={() => onEditTask(item.task)}
                    >
                      编辑
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
