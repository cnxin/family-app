import { useState } from 'react';
import { TASK_RECURRENCES, type HouseholdTask, type TaskRecurrence } from '@family/contracts';
import {
  useArchiveTask,
  useCreateTask,
  useMembers,
  useUpdateTask,
} from '../lib/queries';
import { useHouseholdToday } from '../lib/use-household-today';
import { pushToast } from '../lib/toast';
import { avatarText } from '../lib/visuals';
import { Button, Checkbox, Dialog, Input, selectClass } from './ui';

const RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  once: '只做一次',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

const label = 'mb-1 block text-[12px] text-ink-soft';

/** 在积分页直接新建 / 编辑带奖励积分的家务任务，底层与家庭任务表互通。 */
export function PointsTaskForm({
  editing,
  onClose,
}: {
  editing: HouseholdTask | null;
  onClose: () => void;
}) {
  const today = useHouseholdToday();
  const members = useMembers();
  const create = useCreateTask();
  const update = useUpdateTask();
  const archive = useArchiveTask();

  const [title, setTitle] = useState(editing?.title ?? '');
  const [rewardPoints, setRewardPoints] = useState(
    String(editing && editing.rewardPoints > 0 ? editing.rewardPoints : 10),
  );
  const [recurrence, setRecurrence] = useState<TaskRecurrence>(editing?.recurrence ?? 'daily');
  const [startsOn, setStartsOn] = useState(editing?.startsOn ?? today);
  const [assigneeId, setAssigneeId] = useState(editing?.defaultAssigneeId ?? '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [requiresApproval, setRequiresApproval] = useState(
    editing?.requiresPointsApproval ?? true,
  );
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const busy = create.isPending || update.isPending || archive.isPending;

  function submit() {
    const trimmed = title.trim();
    const points = Number(rewardPoints);
    if (!trimmed) return setMessage('先填一下任务名称');
    if (!Number.isInteger(points) || points < 1 || points > 10000) {
      return setMessage('奖励积分要是 1 到 10000 的整数');
    }
    setMessage(null);
    const body = {
      title: trimmed,
      rewardPoints: points,
      recurrence,
      startsOn,
      defaultAssigneeId: assigneeId || null,
      note: note.trim() || null,
      requiresPointsApproval: requiresApproval,
    };
    if (editing) {
      update.mutate(
        { id: editing.id, body },
        {
          onSuccess: () => {
            pushToast('积分任务已更新', undefined, 'success');
            onClose();
          },
          onError: (error) => setMessage(error instanceof Error ? error.message : '没保存成功'),
        },
      );
    } else {
      create.mutate(body, {
        onSuccess: (created) => {
          pushToast(`积分任务「${created.title}」已发布`, undefined, 'success');
          onClose();
        },
        onError: (error) => setMessage(error instanceof Error ? error.message : '没发布成功'),
      });
    }
  }

  return (
    <Dialog
      title={editing ? `编辑「${editing.title}」` : '新增积分任务'}
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {message ? <p className="text-[13px] text-danger">{message}</p> : null}
          <div className="flex items-center gap-2">
            {editing ? (
              confirmArchive ? (
                <Button
                  className="bg-danger text-on-danger"
                  disabled={busy}
                  onClick={() =>
                    archive.mutate(editing.id, {
                      onSuccess: () => {
                        pushToast(`「${editing.title}」已停用`, undefined, 'success');
                        onClose();
                      },
                    })
                  }
                >
                  确认停用
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  className="text-ink-soft"
                  disabled={busy}
                  onClick={() => setConfirmArchive(true)}
                >
                  停用任务
                </Button>
              )
            ) : null}
            <Button className="flex-1" disabled={busy} onClick={submit}>
              {busy ? '保存中…' : '保存积分任务'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="rounded-lg bg-muted px-3 py-2 text-[12px] text-ink-soft">
          会同步出现在「家庭任务」里，成员在哪边认领和打卡都算数。
        </p>
        <label className="block">
          <span className={label}>任务名称</span>
          <Input
            autoFocus
            value={title}
            maxLength={120}
            placeholder="比如：倒垃圾、洗碗、整理玩具"
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && submit()}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={label}>奖励多少积分</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={10000}
              value={rewardPoints}
              placeholder="10"
              onChange={(event) => setRewardPoints(event.target.value)}
            />
          </label>
          <label className="block">
            <span className={label}>{recurrence === 'once' ? '哪天做' : '从哪天开始'}</span>
            <Input
              type="date"
              value={startsOn}
              onChange={(event) => event.target.value && setStartsOn(event.target.value)}
            />
          </label>
        </div>
        <div>
          <span className={label}>重复周期</span>
          <div className="flex flex-wrap gap-1.5">
            {TASK_RECURRENCES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={recurrence === value}
                onClick={() => setRecurrence(value)}
                className={
                  'rounded-full border px-3 py-1 text-[13px] transition-colors duration-150 ' +
                  (recurrence === value
                    ? 'border-accent bg-accent-soft font-medium text-accent'
                    : 'border-border text-ink-soft hover:bg-muted')
                }
              >
                {RECURRENCE_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className={label}>谁来做</span>
          <select
            className={`${selectClass} w-full`}
            value={assigneeId}
            aria-label="谁来做"
            onChange={(event) => setAssigneeId(event.target.value)}
          >
            <option value="">不指定，谁有空谁认领</option>
            {(members.data ?? []).map((member) => (
              <option key={member.id} value={member.id}>
                {avatarText(member.avatarEmoji)} {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={label}>完成标准或说明（选填）</span>
          <textarea
            value={note}
            rows={2}
            placeholder="比如：垃圾袋换新、台面擦干"
            onChange={(event) => setNote(event.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </label>
        <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
          <Checkbox
            label="需管理员确认后发积分"
            checked={requiresApproval}
            onChange={() => setRequiresApproval((value) => !value)}
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">需管理员确认后发积分</span>
            <span className="mt-0.5 block text-[12px] text-ink-soft">
              打卡后先进入待确认，管理员确认才到账；取消勾选则打卡立即发分
            </span>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
