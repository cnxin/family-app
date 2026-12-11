import type { MemberProfile, TaskOccurrence } from '@family/contracts';
import { useUpdateOccurrence } from '../lib/queries';
import { MemberAvatar } from './visuals';

/** 确认认领时给一下轻触感；桌面没有振动器就什么都不发生。 */
function confirmHaptic() {
  navigator.vibrate?.(10);
}

/** 未认领是按钮，认领给自己之后变成「我的」。别人的任务仍显示名字。 */
export function TaskAssignee({ item, member }: { item: TaskOccurrence; member: MemberProfile }) {
  const update = useUpdateOccurrence();
  if (item.assigneeId === member.id) {
    return (
      <span
        data-task-owner="mine"
        className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-medium text-accent"
      >
        我的
      </span>
    );
  }
  if (!item.assigneeId && item.status === 'pending') {
    return (
      <button
        type="button"
        disabled={update.isPending}
        className="group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        onClick={() => {
          confirmHaptic();
          update.mutate({
            taskId: item.taskId,
            dueDate: item.dueDate,
            body: { assigneeId: member.id },
            assignee: member,
          });
        }}
      >
        <span className="rounded-full bg-warm-soft px-3 py-1 text-[12.5px] font-semibold text-warm shadow-[inset_0_0_0_1px_oklch(0.55_0.13_50/0.16)] transition-[background-color,color,transform] duration-150 group-hover:bg-warm group-hover:text-on-warm group-active:scale-95">
          认领
        </span>
      </button>
    );
  }
  if (!item.assignee) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted/70 py-0.5 pl-1 pr-2 text-xs text-ink-soft">
      <MemberAvatar avatar={item.assignee.avatarEmoji} size="xs" />
      <span>{item.assignee.name}</span>
    </span>
  );
}
