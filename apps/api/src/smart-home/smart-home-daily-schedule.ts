import { BadRequestException } from '@nestjs/common';

/**
 * 每日定时联动（trigger = 'daily_time'）的家庭时区计算与校验：
 * - keyword 存 HH:mm（24 小时制，如 "23:00"、"07:30"）
 * - offsetMinutes 存重复周期：0 = 每天，1 = 工作日（周一至周五），2 = 周末（周六至周日）
 */

export const DAILY_TIME_CYCLES = [0, 1, 2] as const;
export type DailyTimeCycle = (typeof DAILY_TIME_CYCLES)[number];

const HH_MM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const GRACE_WINDOW_MINUTES = 15;

export function assertValidDailySchedule(keyword: string, offsetMinutes: number) {
  if (!HH_MM_RE.test(keyword.trim())) {
    throw new BadRequestException('定时时间格式应为 HH:mm，例如 23:00 或 07:30');
  }
  if (!DAILY_TIME_CYCLES.includes(offsetMinutes as DailyTimeCycle)) {
    throw new BadRequestException('定时重复周期只能是每天、工作日或周末');
  }
}

export function dailyCycleLabel(offsetMinutes: number): string {
  if (offsetMinutes === 1) return '工作日';
  if (offsetMinutes === 2) return '周末';
  return '每天';
}

export interface DailyScheduleEvaluation {
  due: boolean;
  localDate: string;
  occurrenceKey: string;
  reason: string;
}

export function evaluateDailySchedule(
  keyword: string,
  offsetMinutes: number,
  timeZone: string,
  now: Date,
): DailyScheduleEvaluation | null {
  const match = HH_MM_RE.exec(keyword.trim());
  if (!match) return null;
  const targetMinutes = Number(match[1]) * 60 + Number(match[2]);
  const safeZone = timeZone?.trim() || 'Asia/Shanghai';

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(now);
  }

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const localDate = `${get('year')}-${get('month')}-${get('day')}`;
  const rawHour = Number(get('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get('minute'));
  const weekday = get('weekday');
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';

  if (offsetMinutes === 1 && isWeekend) {
    return { due: false, localDate, occurrenceKey: '', reason: '' };
  }
  if (offsetMinutes === 2 && !isWeekend) {
    return { due: false, localDate, occurrenceKey: '', reason: '' };
  }

  const nowMinutes = hour * 60 + minute;
  const delta = nowMinutes - targetMinutes;
  const normalizedTime = `${match[1]}:${match[2]}`;
  const due = delta >= 0 && delta <= GRACE_WINDOW_MINUTES;

  return {
    due,
    localDate,
    occurrenceKey: `daily:${localDate}:${normalizedTime}`,
    reason: `定时 ${dailyCycleLabel(offsetMinutes)} ${normalizedTime} 到了`,
  };
}
