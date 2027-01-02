import { describe, expect, it } from 'vitest';
import type { ReminderSource } from '@family/contracts';
import { reminderTargetHref } from './today-aside';

function makeSource(partial: Partial<ReminderSource> & Pick<ReminderSource, 'module' | 'targetPath'>): ReminderSource {
  return {
    sourceId: '00000000-0000-4000-8000-000000000010',
    occurrenceDate: null,
    title: '测试事项',
    summary: null,
    date: '2027-01-02',
    startsAt: null,
    status: 'scheduled',
    ...partial,
  };
}

describe('reminderTargetHref', () => {
  it('maps menu, task, calendar, travel, and maintenance reminder sources to new routes', () => {
    expect(
      reminderTargetHref({
        source: makeSource({ module: 'menu', date: '2027-01-02', targetPath: '/kitchen?date=2027-01-02' }),
      }),
    ).toBe('/eat/kitchen?date=2027-01-02');

    expect(
      reminderTargetHref({
        source: makeSource({
          module: 'task',
          targetPath: '/tasks?taskId=abc&date=2027-01-02',
        }),
      }),
    ).toBe('/schedule/tasks?taskId=abc&date=2027-01-02');

    expect(
      reminderTargetHref({
        source: makeSource({ module: 'calendar', targetPath: '/calendar' }),
      }),
    ).toBe('/schedule/calendar');

    expect(
      reminderTargetHref({
        source: makeSource({ module: 'travel', targetPath: '/travel?planId=p1' }),
      }),
    ).toBe('/life/travel?planId=p1');

    expect(reminderTargetHref({ source: null })).toBeNull();
  });
});
