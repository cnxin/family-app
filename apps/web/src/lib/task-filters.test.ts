import { describe, expect, it } from 'vitest';
import type { TaskOccurrence } from '@family/contracts';
import { filterTaskOccurrences, formatTaskRecurrenceBadge } from './task-filters';

function makeOccurrence(
  overrides: Partial<TaskOccurrence> & { id: string; assigneeId?: string | null; status?: 'pending' | 'done' | 'skipped' },
): TaskOccurrence {
  return {
    id: overrides.id,
    taskId: '00000000-0000-4000-8000-000000000001',
    dueDate: '2027-01-03',
    status: overrides.status ?? 'pending',
    assigneeId: overrides.assigneeId ?? null,
    assignee: null,
    resolvedById: null,
    resolvedBy: null,
    resolvedAt: null,
    canManageTask: true,
    canUpdate: true,
    pointsAwarded: false,
    pointsApprovalStatus: null,
    proofImageUrl: null,
    task: {
      id: '00000000-0000-4000-8000-000000000001',
      title: '倒垃圾',
      note: null,
      startsOn: '2027-01-03',
      recurrence: 'daily',
      repeatInterval: 1,
      endsOn: null,
      createdById: '00000000-0000-4000-8000-000000000010',
      createdBy: {
        id: '00000000-0000-4000-8000-000000000010',
        householdId: '00000000-0000-4000-8000-000000000099',
        name: '爸爸',
        avatarEmoji: '👨',
        role: 'owner',
        prefersCooking: false,
      },
      defaultAssigneeId: null,
      defaultAssignee: null,
      rewardPoints: 0,
      requiresPointsApproval: true,
      isArchived: false,
      createdAt: '2027-01-03T00:00:00.000Z',
      updatedAt: '2027-01-03T00:00:00.000Z',
    },
  };
}

describe('task-filters', () => {
  it('formats recurrence badges cleanly', () => {
    expect(formatTaskRecurrenceBadge('once', 1)).toBeNull();
    expect(formatTaskRecurrenceBadge('daily', 1)).toBe('每天');
    expect(formatTaskRecurrenceBadge('weekly', 2)).toBe('每 2 周');
    expect(formatTaskRecurrenceBadge('monthly', 1)).toBe('每月');
  });

  it('filters by mine and pending while preserving deep-link highlighted items', () => {
    const rows = [
      makeOccurrence({ id: 'occ-1', assigneeId: 'mem-dad', status: 'done' }),
      makeOccurrence({ id: 'occ-2', assigneeId: 'mem-mom', status: 'pending' }),
      makeOccurrence({ id: 'occ-3', assigneeId: null, status: 'pending' }),
    ];

    expect(filterTaskOccurrences(rows, 'all', 'mem-dad').map((r) => r.id)).toEqual(['occ-1', 'occ-2', 'occ-3']);
    expect(filterTaskOccurrences(rows, 'mine', 'mem-dad').map((r) => r.id)).toEqual(['occ-1']);
    expect(filterTaskOccurrences(rows, 'mine', 'mem-dad', 'occ-2').map((r) => r.id)).toEqual(['occ-1', 'occ-2']);
    expect(filterTaskOccurrences(rows, 'pending', 'mem-dad').map((r) => r.id)).toEqual(['occ-2', 'occ-3']);
    expect(filterTaskOccurrences(rows, 'pending', 'mem-dad', 'occ-1').map((r) => r.id)).toEqual([
      'occ-1',
      'occ-2',
      'occ-3',
    ]);
  });
});
