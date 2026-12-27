import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  householdDateTime,
  householdTimeParts,
  householdToday,
  normalizeHouseholdTimezone,
  SHANGHAI_TIME_ZONE,
  startOfHouseholdDay,
} from '@family/shared';
import { JwtUser } from '../auth/jwt.guard';
import {
  AgentRoutine,
  AgentRoutineItem,
  AgentRoutineKind,
  Member,
} from '../entities';

export interface RoutineCalendarReader {
  list(
    start: string,
    end: string,
    user: JwtUser,
  ): Promise<{ module: string; status: string }[]>;
}
export interface RoutineShoppingReader {
  list(householdId: string, date: string): Promise<{ checked: boolean }[]>;
}
export interface RoutineInventoryReader {
  list(householdId: string): Promise<
    {
      quantity: string;
      lowStockThreshold: string;
      batchSummary?: { expiringCount: number; expiredCount: number } | null;
    }[]
  >;
}
export interface RoutineSmartHomeReader {
  inspect(
    householdId: string,
    timezone: string,
    today: string,
    now: Date,
  ): Promise<string[]>;
}
export interface RoutineReaders {
  calendar: RoutineCalendarReader;
  shopping: RoutineShoppingReader;
  inventory: RoutineInventoryReader;
  smartHome: RoutineSmartHomeReader;
}
export const ROUTINE_CALENDAR = 'AGENT_ROUTINE_CALENDAR';
export const ROUTINE_SHOPPING = 'AGENT_ROUTINE_SHOPPING';
export const ROUTINE_INVENTORY = 'AGENT_ROUTINE_INVENTORY';
export const ROUTINE_SMART_HOME = 'AGENT_ROUTINE_SMART_HOME';

export { SHANGHAI_TIME_ZONE };
export const DAY_MS = 86_400_000;
export const DEFAULT_NIGHTLY_HOUR = 21;
export const DEFAULT_WEEKLY_HOUR = 20;
export const DEFAULT_SCHEDULE_MINUTE = 0;
export const SUNDAY = 0;
export const ROUTINE_KINDS: AgentRoutineKind[] = [
  'nightly_digest',
  'weekly_report',
];

export interface UpdateAgentRoutineInput {
  enabled?: boolean;
  scheduleHour?: number;
  scheduleMinute?: number;
  nextRunAt?: string;
  expectedVersion: number;
}

export interface ConfigureNightlyDeliveryInput {
  enabled: boolean;
  expectedSettingsVersion: number;
  expectedRoutineVersion: number;
}

export interface EnqueueRoutineNotificationInput {
  householdId: string;
  routineKind: AgentRoutineKind;
  sourceType: string;
  sourceId: string;
  type: string;
  title: string;
  summary: string;
  targetPath: string;
}

export function addDateDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export async function queryHouseholdTimezone(
  executor: Pick<EntityManager, 'query'>,
  householdId: string,
): Promise<string> {
  const [row]: { timezone: string | null }[] = await executor.query(
    'SELECT timezone FROM households WHERE id = $1',
    [householdId],
  );
  return normalizeHouseholdTimezone(row?.timezone);
}

export function weekdayForDate(date: string) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

export const weekdayForShanghaiDate = weekdayForDate;

export function householdDayBounds(timezone = SHANGHAI_TIME_ZONE, now = new Date()) {
  const tz = normalizeHouseholdTimezone(timezone);
  const date = householdToday(tz, now);
  return {
    date,
    start: startOfHouseholdDay(tz, date),
    end: startOfHouseholdDay(tz, addDateDays(date, 1)),
  };
}

export function shanghaiDayBounds(now = new Date()) {
  return householdDayBounds(SHANGHAI_TIME_ZONE, now);
}

export function householdWeekBounds(timezone = SHANGHAI_TIME_ZONE, now = new Date()) {
  const tz = normalizeHouseholdTimezone(timezone);
  const date = householdToday(tz, now);
  const weekday = weekdayForDate(date);
  const daysSinceMonday = weekday === SUNDAY ? 6 : weekday - 1;
  const startDate = addDateDays(date, -daysSinceMonday);
  return {
    startDate,
    endDate: addDateDays(startDate, 6),
    start: startOfHouseholdDay(tz, startDate),
    end: startOfHouseholdDay(tz, addDateDays(startDate, 7)),
  };
}

export function shanghaiWeekBounds(now = new Date()) {
  return householdWeekBounds(SHANGHAI_TIME_ZONE, now);
}

export function nextScheduledAt(
  hour: number,
  minute: number,
  now = new Date(),
  timezone = SHANGHAI_TIME_ZONE,
) {
  const tz = normalizeHouseholdTimezone(timezone);
  const date = householdToday(tz, now);
  const todayCandidate = householdDateTime(tz, date, hour, minute);
  if (todayCandidate.getTime() > now.getTime()) return todayCandidate;
  return householdDateTime(tz, addDateDays(date, 1), hour, minute);
}

export function nextWeeklyScheduledAt(
  hour: number,
  minute: number,
  now = new Date(),
  weekday = SUNDAY,
  timezone = SHANGHAI_TIME_ZONE,
) {
  const tz = normalizeHouseholdTimezone(timezone);
  const date = householdToday(tz, now);
  const currentWeekday = weekdayForDate(date);
  const daysAhead = (weekday - currentWeekday + 7) % 7;
  const targetDate = addDateDays(date, daysAhead);
  const candidate = householdDateTime(tz, targetDate, hour, minute);
  if (candidate.getTime() > now.getTime()) return candidate;
  return householdDateTime(tz, addDateDays(targetDate, 7), hour, minute);
}

export function localTimeParts(value: Date, timezone = SHANGHAI_TIME_ZONE) {
  const tz = normalizeHouseholdTimezone(timezone);
  const parts = householdTimeParts(tz, value);
  return { date: parts.date, hour: parts.hour, minute: parts.minute };
}

export function shanghaiTimeParts(value: Date) {
  return localTimeParts(value, SHANGHAI_TIME_ZONE);
}

export function nextWeeklyAfter(
  routine: AgentRoutine,
  now: Date,
  timezone = SHANGHAI_TIME_ZONE,
) {
  const tz = normalizeHouseholdTimezone(timezone);
  const previous = householdTimeParts(tz, routine.nextRunAt);
  let targetDate = addDateDays(previous.date, 7);
  let next = householdDateTime(tz, targetDate, routine.scheduleHour, routine.scheduleMinute);
  while (next.getTime() <= now.getTime()) {
    targetDate = addDateDays(targetDate, 7);
    next = householdDateTime(tz, targetDate, routine.scheduleHour, routine.scheduleMinute);
  }
  return next;
}

export function untrustedText(value: string, maximum: number) {
  return value
    .replace(
      /\b(?:AGENT_DATA_KEY|AGENT_MCP_KEY|OPENWEATHER_API_KEY|MOVIEPILOT_API_KEY|PLEX_TOKEN|EMBY_API_KEY)\s*[:=]\s*[^\s,;]+/gi,
      '[敏感信息已隐藏]',
    )
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum);
}

export function ownerUser(owner: Member): JwtUser {
  return {
    sub: owner.accountId ?? '',
    accountId: owner.accountId ?? '',
    memberId: owner.id,
    householdId: owner.householdId,
    sid: '',
    name: owner.name,
    role: owner.role,
  };
}

export function assertRoutineKind(kind: string): asserts kind is AgentRoutineKind {
  if (!ROUTINE_KINDS.includes(kind as AgentRoutineKind)) {
    throw new BadRequestException('不支持的例行任务类型');
  }
}

export function presentRoutine(routine: AgentRoutine) {
  return {
    id: routine.id,
    kind: routine.kind,
    enabled: routine.enabled,
    scheduleHour: routine.scheduleHour,
    scheduleMinute: routine.scheduleMinute,
    lastRunAt: routine.lastRunAt,
    nextRunAt: routine.nextRunAt,
    version: routine.version,
    createdAt: routine.createdAt,
    updatedAt: routine.updatedAt,
  };
}

export async function queuePendingRoutineItem(
  manager: EntityManager,
  input: EnqueueRoutineNotificationInput,
) {
  const items = manager.getRepository(AgentRoutineItem);
  const existing = await items.findOneBy({
    householdId: input.householdId,
    routineKind: input.routineKind,
    sourceType: untrustedText(input.sourceType, 40),
    sourceId: untrustedText(input.sourceId, 120),
  });
  if (existing) return false;
  const summary = untrustedText(input.summary, 200);
  if (!summary) throw new BadRequestException('例行通知摘要不能为空');
  await items.save(
    items.create({
      householdId: input.householdId,
      routineKind: input.routineKind,
      sourceType: untrustedText(input.sourceType, 40) || 'unknown',
      sourceId: untrustedText(input.sourceId, 120),
      summary,
      status: 'pending',
      digestedAt: null,
    }),
  );
  return true;
}

export function buildRoutineDigest(
  pending: AgentRoutineItem[],
  calendarEntries: Awaited<ReturnType<RoutineCalendarReader['list']>>,
  smartHomeNotes: readonly string[] = [],
) {
  const taskCount = calendarEntries.filter(
    (entry) => entry.module === 'task' && entry.status === 'pending',
  ).length;
  const menuCount = calendarEntries.filter((entry) => entry.module === 'menu').length;
  const scheduleCount = calendarEntries.filter(
    (entry) => !['task', 'menu'].includes(entry.module),
  ).length;
  const parts = [
    `今日要闻：待办 ${taskCount} 项，家庭安排 ${scheduleCount} 项，菜单 ${menuCount} 餐。`,
  ];
  for (const note of smartHomeNotes) {
    const line = untrustedText(note, 160);
    if (!line) continue;
    const candidate = [...parts, line].join('\n');
    if (candidate.length > 500) break;
    parts.push(line);
  }
  const digestedIds: string[] = [];
  for (const item of pending) {
    const line = `待处理：${untrustedText(item.summary, 200)}`;
    const candidate = [...parts, line].join('\n');
    if (candidate.length > 500) break;
    parts.push(line);
    digestedIds.push(item.id);
  }
  if (!digestedIds.length && !calendarEntries.length && !smartHomeNotes.length) {
    parts.push('今天没有待处理事项。');
  }
  return { body: parts.join('\n').slice(0, 500), digestedIds };
}
