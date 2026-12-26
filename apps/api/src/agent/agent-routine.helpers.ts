import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { todayInShanghai } from '@family/shared';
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

export const SHANGHAI_TIME_ZONE = 'Asia/Shanghai';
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

export function shanghaiDayBounds(now = new Date()) {
  const date = todayInShanghai(now);
  const start = new Date(`${date}T00:00:00+08:00`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export function weekdayForShanghaiDate(date: string) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

export function shanghaiWeekBounds(now = new Date()) {
  const date = todayInShanghai(now);
  const weekday = weekdayForShanghaiDate(date);
  const daysSinceMonday = weekday === SUNDAY ? 6 : weekday - 1;
  const startDate = addDateDays(date, -daysSinceMonday);
  const start = new Date(`${startDate}T00:00:00+08:00`);
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}

export function nextScheduledAt(hour: number, minute: number, now = new Date()) {
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const date = todayInShanghai(now);
  const todayCandidate = new Date(`${date}T${time}:00+08:00`);
  if (todayCandidate.getTime() > now.getTime()) return todayCandidate;
  return new Date(`${addDateDays(date, 1)}T${time}:00+08:00`);
}

export function nextWeeklyScheduledAt(
  hour: number,
  minute: number,
  now = new Date(),
  weekday = SUNDAY,
) {
  const date = todayInShanghai(now);
  const currentWeekday = weekdayForShanghaiDate(date);
  const daysAhead = (weekday - currentWeekday + 7) % 7;
  const targetDate = addDateDays(date, daysAhead);
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const candidate = new Date(`${targetDate}T${time}:00+08:00`);
  if (candidate.getTime() > now.getTime()) return candidate;
  return new Date(`${addDateDays(targetDate, 7)}T${time}:00+08:00`);
}

export function shanghaiTimeParts(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHANGHAI_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value);
  return {
    hour: Number(parts.find((part) => part.type === 'hour')?.value),
    minute: Number(parts.find((part) => part.type === 'minute')?.value),
  };
}

export function nextWeeklyAfter(routine: AgentRoutine, now: Date) {
  let next = new Date(routine.nextRunAt.getTime() + 7 * DAY_MS);
  while (next.getTime() <= now.getTime()) {
    next = new Date(next.getTime() + 7 * DAY_MS);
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
