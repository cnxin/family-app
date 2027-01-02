import type { TaskOccurrence, TaskRecurrence } from '@family/contracts';

export type TaskListFilter = 'all' | 'mine' | 'pending';

export const TASK_RECURRENCE_SHORT: Record<TaskRecurrence, string> = {
  once: '单次',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

export function formatTaskRecurrenceBadge(
  recurrence: TaskRecurrence,
  repeatInterval = 1,
): string | null {
  if (recurrence === 'once') return null;
  if (repeatInterval <= 1) return TASK_RECURRENCE_SHORT[recurrence];
  const unit = { daily: '天', weekly: '周', monthly: '个月' }[recurrence];
  return `每 ${repeatInterval} ${unit}`;
}

export function filterTaskOccurrences(
  items: readonly TaskOccurrence[],
  filter: TaskListFilter,
  currentMemberId: string | undefined,
  highlightedId?: string | null,
): TaskOccurrence[] {
  if (filter === 'all') return [...items];
  return items.filter((item) => {
    if (highlightedId && item.id === highlightedId) return true;
    if (filter === 'mine') return Boolean(currentMemberId && item.assigneeId === currentMemberId);
    return item.status === 'pending';
  });
}
