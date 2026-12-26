import type {
  TaskPointsApproval,
  TaskPointsApprovalStatus,
} from '@family/contracts';
import { avatarText } from '../lib/visuals';
import { timeLabel } from './points-lists';
import { Button, SectionTitle } from './ui';

const APPROVAL_STATUS_LABEL: Record<TaskPointsApprovalStatus, string> = {
  pending: '待确认',
  approved: '已发放',
  rejected: '已退回',
  cancelled: '已取消',
  reversed: '已撤销',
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

export function TaskPointsApprovalsCard({
  approvals,
  pendingCount,
  showHistory,
  onToggleHistory,
  manager,
  focusedApprovalId,
  onPreviewPhoto,
  onApprove,
  onReject,
}: {
  approvals: TaskPointsApproval[];
  pendingCount: number;
  showHistory: boolean;
  onToggleHistory: () => void;
  manager: boolean;
  focusedApprovalId: string | null;
  onPreviewPhoto: (photo: { title: string; url: string }) => void;
  onApprove: (approval: TaskPointsApproval) => void;
  onReject: (approval: TaskPointsApproval) => void;
}) {
  const hasHistory = approvals.length > pendingCount;
  const visible = showHistory ? approvals : approvals.filter((one) => one.status === 'pending');
  if (visible.length === 0 && !hasHistory) return null;

  return (
    <section>
      <SectionTitle
        right={
          hasHistory ? (
            <button
              type="button"
              onClick={onToggleHistory}
              className="text-[12px] font-medium text-accent hover:underline"
            >
              {showHistory ? '只看待确认' : `查看审批记录（${approvals.length}）`}
            </button>
          ) : undefined
        }
      >
        {manager
          ? `任务积分确认${pendingCount ? `（${pendingCount} 待确认）` : ''}`
          : '我的任务积分进度'}
      </SectionTitle>
      {visible.length === 0 ? (
        <div className="surface-card rounded-card border border-border bg-surface px-4 py-3 text-[13px] text-ink-soft">
          当前没有待确认的任务积分。
        </div>
      ) : (
        <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
          {visible.map((one, index) => (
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
                  <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-soft">
                    备注：{one.decisionNote}
                  </p>
                ) : null}
              </div>
              {one.proofImageUrl ? (
                <button
                  type="button"
                  aria-label={`查看${one.taskTitle}打卡照片`}
                  onClick={() => onPreviewPhoto({ title: one.taskTitle, url: one.proofImageUrl! })}
                  className="size-10 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-inset ring-border/70"
                >
                  <img src={one.proofImageUrl} alt="打卡照片" className="size-full object-cover" />
                </button>
              ) : null}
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
  );
}
