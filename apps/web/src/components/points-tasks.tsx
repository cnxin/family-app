import { useMemo, useRef, useState } from 'react';
import type {
  HouseholdTask,
  MemberProfile,
  TaskOccurrence,
  TaskPointsApproval,
  TaskRecurrence,
} from '@family/contracts';
import { uploadErrorMessage, uploadPhoto } from '../lib/api';
import { useUpdateOccurrence } from '../lib/queries';
import { pushToast } from '../lib/toast';
import { TaskPointsApprovalsCard } from './points-task-approvals';
import { TaskAssignee } from './task-assignee';
import { Button, Checkbox, Dialog, EmptyState, SectionTitle } from './ui';

const RECURRENCE_BADGE: Record<TaskRecurrence, string> = {
  once: '单次',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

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
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoTarget, setPhotoTarget] = useState<TaskOccurrence | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ title: string; url: string } | null>(null);
  const [showHistory, setShowHistory] = useState(Boolean(focusedApprovalId));
  const [scope, setScope] = useState<'today' | 'upcoming'>('today');

  const pointsOccurrences = useMemo(
    () => occurrences.filter((item) => item.task.rewardPoints > 0),
    [occurrences],
  );
  const todayOccurrences = useMemo(
    () =>
      pointsOccurrences.filter(
        (item) =>
          item.dueDate <= today ||
          (item.status === 'done' && item.pointsApprovalStatus === 'pending'),
      ),
    [pointsOccurrences, today],
  );
  const visibleOccurrences = scope === 'today' ? todayOccurrences : pointsOccurrences;
  const pendingCount = useMemo(
    () => approvals.filter((one) => one.status === 'pending').length,
    [approvals],
  );
  const rejectionNotes = useMemo(() => {
    const map = new Map<string, string>();
    for (const one of approvals) {
      const key = `${one.taskId}:${one.dueDate}`;
      if (one.status === 'rejected' && one.decisionNote && !map.has(key)) {
        map.set(key, one.decisionNote);
      }
    }
    return map;
  }, [approvals]);

  function submitOccurrence(item: TaskOccurrence, nextStatus: 'done' | 'pending', proofImageUrl?: string) {
    update.mutate(
      {
        taskId: item.taskId,
        dueDate: item.dueDate,
        body: {
          status: nextStatus,
          ...(proofImageUrl !== undefined ? { proofImageUrl } : {}),
        },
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

  async function pickProofPhoto(file: File | undefined) {
    const target = photoTarget;
    setPhotoTarget(null);
    if (!file || !target) return;
    setUploadingId(target.id);
    try {
      const url = await uploadPhoto(file);
      submitOccurrence(target, 'done', url);
    } catch (error) {
      pushToast(uploadErrorMessage(error, '打卡照片没传上去，再试一次'), undefined, 'error');
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        aria-label="上传打卡照片"
        className="hidden"
        onChange={(event) => {
          void pickProofPhoto(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      <TaskPointsApprovalsCard
        approvals={approvals}
        pendingCount={pendingCount}
        showHistory={showHistory}
        onToggleHistory={() => setShowHistory((value) => !value)}
        manager={manager}
        focusedApprovalId={focusedApprovalId}
        onPreviewPhoto={setPreviewPhoto}
        onApprove={onApprove}
        onReject={onReject}
      />

      <section>
        <SectionTitle
          right={
            pointsOccurrences.length > 0 ? (
              <div className="inline-flex rounded-full bg-muted p-0.5 text-[11.5px] font-medium">
                <button
                  type="button"
                  aria-pressed={scope === 'today'}
                  onClick={() => setScope('today')}
                  className={
                    'rounded-full px-2.5 py-0.5 transition-colors ' +
                    (scope === 'today' ? 'bg-surface text-ink shadow-xs' : 'text-ink-soft')
                  }
                >
                  今日（{todayOccurrences.length}）
                </button>
                <button
                  type="button"
                  aria-pressed={scope === 'upcoming'}
                  onClick={() => setScope('upcoming')}
                  className={
                    'rounded-full px-2.5 py-0.5 transition-colors ' +
                    (scope === 'upcoming' ? 'bg-surface text-ink shadow-xs' : 'text-ink-soft')
                  }
                >
                  未来两周（{pointsOccurrences.length}）
                </button>
              </div>
            ) : undefined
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
        ) : !visibleOccurrences.length ? (
          <div className="surface-card flex items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3.5 text-[13px] text-ink-soft">
            <span>今天没有待做的积分任务，未来两周还有 {pointsOccurrences.length} 项安排。</span>
            <Button
              variant="outline"
              className="h-8 shrink-0 rounded-full px-3 text-[12.5px]"
              onClick={() => setScope('upcoming')}
            >
              查看未来两周
            </Button>
          </div>
        ) : (
          <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
            {visibleOccurrences.map((item, index) => {
              const pts = item.task.rewardPoints;
              const rejected = item.pointsApprovalStatus === 'rejected' && item.status === 'pending';
              const rejectionNote = rejected ? rejectionNotes.get(`${item.taskId}:${item.dueDate}`) : undefined;
              const badgeTone = item.pointsAwarded
                ? 'bg-accent-soft text-accent'
                : item.status === 'done' && item.pointsApprovalStatus === 'pending'
                  ? 'bg-warm-soft text-warm'
                  : rejected
                    ? 'bg-danger/12 text-danger'
                    : 'bg-warm-soft/85 text-warm';
              const badgeText = item.pointsAwarded
                ? `已发 +${pts} 分`
                : item.status === 'done' && item.pointsApprovalStatus === 'pending'
                  ? `待确认 +${pts} 分`
                  : rejected
                    ? `退回重做 +${pts} 分`
                    : `+${pts} 分`;

              return (
                <div
                  key={item.id}
                  className={
                    'flex min-h-[56px] items-center gap-2.5 px-4 py-3 transition-colors duration-150 hover:bg-muted/30 ' +
                    (index ? 'border-t border-border/75' : '')
                  }
                >
                  <Checkbox
                    label={`打卡${item.task.title}`}
                    checked={item.status === 'done'}
                    disabled={!item.canUpdate || update.isPending || uploadingId === item.id}
                    onChange={() => submitOccurrence(item, item.status === 'done' ? 'pending' : 'done')}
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
                    {rejectionNote ? (
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-danger">退回原因：{rejectionNote}</p>
                    ) : item.task.note ? (
                      <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-soft">{item.task.note}</p>
                    ) : null}
                  </div>
                  {item.proofImageUrl ? (
                    <button
                      type="button"
                      aria-label={`查看${item.task.title}打卡照片`}
                      onClick={() => setPreviewPhoto({ title: item.task.title, url: item.proofImageUrl! })}
                      className="size-9 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-inset ring-border/70"
                    >
                      <img src={item.proofImageUrl} alt="打卡照片" className="size-full object-cover" />
                    </button>
                  ) : item.status !== 'done' && item.canUpdate ? (
                    <Button
                      variant="ghost"
                      className="h-8 shrink-0 rounded-full px-2 text-[12px] text-ink-soft"
                      aria-label={`拍照打卡${item.task.title}`}
                      disabled={update.isPending || uploadingId === item.id}
                      onClick={() => {
                        setPhotoTarget(item);
                        photoInputRef.current?.click();
                      }}
                    >
                      {uploadingId === item.id ? '上传中…' : '拍照打卡'}
                    </Button>
                  ) : null}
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

      {previewPhoto ? (
        <Dialog title={`「${previewPhoto.title}」打卡照片`} onClose={() => setPreviewPhoto(null)} maxWidth={480}>
          <div className="overflow-hidden rounded-xl bg-muted">
            <img src={previewPhoto.url} alt={previewPhoto.title} className="max-h-[70vh] w-full object-contain" />
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
