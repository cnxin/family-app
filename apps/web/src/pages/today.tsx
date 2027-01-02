import { useState } from 'react';
import type { TaskOccurrence } from '@family/contracts';
import { householdToday } from '@family/shared';
import { useAuth } from '../lib/auth';
import { useHouseholdToday } from '../lib/use-household-today';
import {
  shiftDays,
  useCalendarEntries,
  useMenusOfDate,
  useReminders,
  useShoppingList,
  useTaskRange,
  useAttention,
  useUpdateOccurrence,
} from '../lib/queries';
import { toNewRoute } from '../lib/routes';
import { Checkbox, EmptyState, Page, Panel } from '../components/ui';
import { Skeleton } from '../components/skeleton';
import { SoftLink } from '../components/soft-link';
import { TodayToolbar, type TodayFilter, type TodayStat } from '../components/today-hero';
import { TodayMeals } from '../components/today-meals';
import { TodayReminders, TodayShopping } from '../components/today-aside';
import { TodayDevices } from '../components/today-devices';
import { AttentionSection, nextHouseholdMidnight, useAttentionSnooze } from '../components/attention-card';
import { QueryFailure, QueryFrame, StaleNotice, queryPhase } from '../components/query-state';
import { TaskAssignee } from '../components/task-assignee';
import { TaskDetail } from '../components/task-detail';
import { MemberAvatar } from '../components/visuals';

function greeting(timezone: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(new Date()),
  );
  if (hour < 11) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/** 按家庭日期显示，不跟这台设备的日历走。 */
function dateLine(iso: string) {
  const date = new Date(`${iso}T12:00:00Z`);
  const day = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(date);
  const week = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' }).format(date);
  return `${day} ${week}`;
}

function hhmm(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(value));
}

export function TodayPage() {
  const { session } = useAuth();
  const today = useHouseholdToday();
  const timezone = session?.householdTimezone ?? 'Asia/Shanghai';

  const range = useTaskRange(today, shiftDays(today, 2));
  const menus = useMenusOfDate(today);
  const reminders = useReminders('scheduled');
  const shopping = useShoppingList(today);
  const calendar = useCalendarEntries(today, today);
  const attention = useAttention();
  const update = useUpdateOccurrence();
  const [detail, setDetail] = useState<TaskOccurrence | null>(null);
  const [filter, setFilter] = useState<TodayFilter>('all');
  const memberId = session?.member.id ?? '';
  const { visible: visibleAttention, snooze } = useAttentionSnooze(attention.data?.items ?? [], memberId);
  const activeFilter: TodayFilter = filter === 'attention' && visibleAttention.length === 0 ? 'all' : filter;
  const attentionToday = attention.data?.today ?? today;

  const all = range.data ?? [];
  const todays = all.filter((item) => item.dueDate === today);
  const mine = todays.filter((item) => item.assigneeId === memberId);
  const family = todays.filter((item) => item.assigneeId !== memberId);
  const later = all.filter((item) => item.dueDate !== today && item.status === 'pending');
  const open = todays.filter((item) => item.status === 'pending');
  const unclaimed = open.filter((item) => !item.assigneeId);

  // 只看家庭时区今天之内还没到点的提醒——「今天」这一页不该把下周或明早 7 点的事摆出来
  const todayReminders = (reminders.data ?? [])
    .filter((one) => householdToday(timezone, new Date(one.remindAt)) === today)
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt));

  const toBuy = (shopping.data ?? []).filter((item) => !item.checked);
  // 日历里的 task / menu 就是上面那两块，首页再列一遍等于同一件事说三次
  const events = (calendar.data ?? [])
    .filter((one) => one.module !== 'task' && one.module !== 'menu')
    .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));

  const stats: TodayStat[] = [
    { key: 'task', label: '今天要做', value: open.length, unit: '件', to: '/schedule/tasks', tone: 'accent' },
    { key: 'buy', label: '要买的', value: toBuy.length, unit: '样', to: '/house/shopping', tone: 'warm' },
    { key: 'remind', label: '待提醒', value: todayReminders.length, unit: '条', to: '/schedule/reminders' },
  ];

  return (
    <Page
      title={`${greeting(timezone)}，${session?.member.name ?? ''}`}
      subtitle={
        range.isPending
          ? `${dateLine(today)} · 正在读今天的安排…`
          : range.isError && range.data === undefined
            ? `${dateLine(today)} · 今天的任务没加载出来`
            : `${dateLine(today)} · ${
                open.length === 0
                  ? '今天没有待办了'
                  : `还有 ${open.length} 件${unclaimed.length ? `，${unclaimed.length} 件没人认领` : ''}`
              }`
      }
      actions={
        <SoftLink
          to="/me/profile"
          aria-label="个人设置"
          className="inline-flex shrink-0 rounded-full transition-transform duration-150 active:scale-95 lg:hidden"
        >
          <MemberAvatar avatar={session?.member.avatarEmoji} fallback="我" size="lg" />
        </SoftLink>
      }
      toolbar={
        <TodayToolbar
          filter={activeFilter}
          onFilter={setFilter}
          attentionCount={visibleAttention.length}
          stats={stats}
        />
      }
    >
      <div
        data-today-layout
        className={
          'flex min-h-0 w-full flex-1 flex-col gap-5 ' +
          (activeFilter === 'all' && visibleAttention.length ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start lg:gap-6' : '')
        }
      >
      {activeFilter !== 'attention' ? (
      <div data-today-main className="flex min-w-0 flex-col gap-5">
        {activeFilter === 'all' || activeFilter === 'meals' ? (
        <section>
          <div className="mb-2.5 flex items-baseline justify-between px-1">
            <h2 className="text-[13px] font-semibold tracking-[0.02em] text-ink-soft">今天吃什么</h2>
            <SoftLink to="/eat/kitchen" className="text-[13px] font-medium text-ink-soft hover:text-ink">
              去厨房 <span aria-hidden="true">›</span>
            </SoftLink>
          </div>
          <TodayMeals
            menus={menus.data ?? []}
            date={today}
            pending={menus.isPending}
            failed={menus.isError && menus.data === undefined}
            stale={menus.isError && menus.data !== undefined}
            onRetry={() => void menus.refetch()}
          />
        </section>
        ) : null}

        {activeFilter === 'all' || activeFilter === 'devices' ? <TodayDevices /> : null}

        {activeFilter === 'all' || activeFilter === 'tasks' ? (
        <Panel
          title="今日待办"
          right={
            <div className="flex shrink-0 items-center gap-2.5">
              {todays.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold tabular-nums text-ink-soft">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20">
                    <circle cx="10" cy="10" r="7.5" fill="none" stroke="var(--color-muted)" strokeWidth="2.4" />
                    <circle
                      cx="10"
                      cy="10"
                      r="7.5"
                      fill="none"
                      stroke="var(--color-accent)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.round(((todays.length - open.length) / todays.length) * 47.1)} 60`}
                      transform="rotate(-90 10 10)"
                    />
                  </svg>
                  {todays.length - open.length}/{todays.length}
                </span>
              ) : null}
              <SoftLink to="/schedule/tasks" className="shrink-0 text-[13px] font-medium text-ink-soft hover:text-ink">
                全部任务 <span aria-hidden="true">›</span>
              </SoftLink>
            </div>
          }
        >
          <QueryFrame
            query={range}
            skeleton={
              <div className="px-4 py-3.5">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="mt-3 h-4 w-3/5" />
                <Skeleton className="mt-3 h-4 w-1/3" />
              </div>
            }
          >
            {todays.length === 0 ? (
            <EmptyState emoji="✅" title="今天没有安排任务" hint="轻松一天" />
          ) : (
            <>
              {([{ label: '我的', rows: mine }, { label: '全家', rows: family }] as const)
                .filter((group) => group.rows.length)
                .map((group) => (
                  <div key={group.label} data-task-group={group.label === '我的' ? 'mine' : 'family'}>
                    <p className="px-4 pb-1 pt-2.5 text-[11.5px] font-semibold tracking-wide text-ink-soft">{group.label}</p>
                    {group.rows.map((item) => (
                      <div
                        key={item.id}
                        data-task-row={item.taskId}
                        className="flex min-h-[50px] items-center gap-3 border-b border-border/65 px-4 py-2 transition-colors duration-150 last:border-b-0 hover:bg-muted/30"
                      >
                        <Checkbox
                          label={`完成${item.task.title}`}
                          checked={item.status === 'done'}
                          disabled={!item.canUpdate || update.isPending}
                          onChange={() =>
                            update.mutate({
                              taskId: item.taskId,
                              dueDate: item.dueDate,
                              body: { status: item.status === 'done' ? 'pending' : 'done' },
                            })
                          }
                        />
                        <button
                          type="button"
                          aria-label={`看看${item.task.title}`}
                          onClick={() => setDetail(item)}
                          className={
                            'min-h-11 min-w-0 flex-1 truncate rounded-md text-left text-[14.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ' +
                            (item.status === 'done' ? 'font-normal text-ink-soft line-through' : 'text-ink')
                          }
                        >
                          {item.task.title}
                        </button>
                        {session ? <TaskAssignee item={item} member={session.member} /> : null}
                      </div>
                    ))}
                  </div>
                ))}
            </>
            )}
          </QueryFrame>

          {/* 接下来两天压在今天下面，灰一点——是提醒不是任务 */}
          {later.length ? (
            <div className="border-t border-border/65 bg-muted/35 px-4 py-2.5">
              <p className="pb-1.5 text-[11.5px] font-semibold tracking-wide text-ink-soft">接下来两天</p>
              <div className="flex flex-col gap-1.5">
                {later.slice(0, 4).map((item) => (
                  <div key={item.id} className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-border" />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink-soft">
                      {item.task.title}
                    </span>
                    <span className="shrink-0 rounded-md bg-surface/80 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-soft">
                      {item.dueDate.slice(5)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Panel>
        ) : null}

        {activeFilter === 'all' ? (
        <>
        <Panel
          grow={false}
          title={`今天还有${events.length ? ` · ${events.length}` : ''}`}
          right={
            <SoftLink to="/schedule/calendar" className="shrink-0 text-[13px] font-medium text-accent hover:underline">
              日历 <span aria-hidden="true">›</span>
            </SoftLink>
          }
        >
          {calendar.isPending ? (
            <div className="px-4 py-3">
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : calendar.isError && calendar.data === undefined ? (
            <QueryFailure onRetry={() => void calendar.refetch()} />
          ) : (
            <>
            {calendar.isError ? <StaleNotice onRetry={() => void calendar.refetch()} /> : null}
            {events.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-ink-soft">日历上没有别的安排了</p>
          ) : (
            events.map((entry) => {
              const target = toNewRoute(entry.targetPath);
              const body = (
                <>
                  <span className="w-12 shrink-0 rounded-md bg-muted/80 px-1.5 py-0.5 text-center text-[11.5px] font-medium tabular-nums text-ink-soft">
                    {entry.startsAt ? hhmm(entry.startsAt, timezone) : '全天'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{entry.title}</span>
                  {entry.summary ? (
                    <span className="hidden shrink-0 truncate text-[12px] text-ink-soft sm:block">
                      {entry.summary}
                    </span>
                  ) : null}
                </>
              );
              const cls =
                'flex items-center gap-2.5 border-b border-border/65 px-4 py-2.5 last:border-b-0 transition-colors duration-150';
              return target ? (
                <SoftLink key={entry.id} to={target} className={`${cls} hover:bg-muted/45`}>
                  {body}
                </SoftLink>
              ) : (
                <div key={entry.id} className={cls}>
                  {body}
                </div>
              );
            })
          )}
            </>
          )}
        </Panel>

        <div className="grid gap-4 sm:grid-cols-2">
          <TodayReminders
            items={todayReminders}
            timeZone={timezone}
            phase={queryPhase(reminders)}
            onRetry={() => void reminders.refetch()}
          />
          <TodayShopping items={toBuy} phase={queryPhase(shopping)} onRetry={() => void shopping.refetch()} />
        </div>
        </>
        ) : null}
      </div>
      ) : null}
      {activeFilter === 'all' || activeFilter === 'attention' ? (
      queryPhase(attention) === 'pending' ? (
        <aside data-today-attention className="min-w-0">
          <Skeleton className="h-24 w-full" />
        </aside>
      ) : queryPhase(attention) === 'failed' ? (
        <aside data-today-attention className="min-w-0">
          <QueryFailure onRetry={() => void attention.refetch()} />
        </aside>
      ) : visibleAttention.length || queryPhase(attention) === 'stale' ? (
        <aside data-today-attention className="min-w-0 lg:sticky lg:top-6">
          {queryPhase(attention) === 'stale' ? <StaleNotice onRetry={() => void attention.refetch()} /> : null}
          {visibleAttention.length ? (
            <AttentionSection
              items={visibleAttention}
              today={attentionToday}
              onSnooze={(key) => snooze(key, nextHouseholdMidnight(attentionToday, timezone))}
            />
          ) : null}
        </aside>
      ) : null
      ) : null}
      </div>
      {detail ? <TaskDetail item={detail} onClose={() => setDetail(null)} /> : null}
    </Page>
  );
}
