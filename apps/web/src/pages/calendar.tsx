import { useEffect, useMemo, useState } from 'react';
import { isDateOnly } from '@family/shared';
import { useCreateIntent } from '../lib/create-intent';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { CalendarEntry } from '@family/contracts';
import {
  calendarRange,
  parseDate,
  shiftMonth,
  startOfMonth,
  toDateStr,
} from '../components/calendar-month';
import { AgendaFlow, MODULE_NAV_KEY, MODULE_TINT, MonthBoard, WeekColumns } from '../components/calendar-views';
import { EventForm } from '../components/event-form';
import { NavIcon } from '../components/nav-icon';
import { useCalendarEntries, useDeleteCalendarEvent } from '../lib/queries';
import { MISSING_TARGET, toNewRoute } from '../lib/routes';
import { pushToast } from '../lib/toast';
import { QueryFailure, QueryFrame } from '../components/query-state';
import { Button, Dialog, EmptyState, Page, Panel, Segmented } from '../components/ui';
import { ListSkeleton } from '../components/skeleton';

type View = 'month' | 'week' | 'agenda';

const VIEW_KEY = 'family-app.calendar-view';

/**
 * 没指定视图时：桌面默认「月」——宽屏要的是空间感，一眼看完整月分布；
 * 手机默认「流」——一屏放不下七列也画不清月格，按天往下滚最顺。
 * 选过之后记住选择（只存在这台设备上，读写都包 try/catch，隐私模式下会抛）。
 */
function defaultView(): View {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'month' || saved === 'week' || saved === 'agenda') return saved;
  } catch {
    /* 隐私模式读不到就按屏幕来 */
  }
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
    ? 'month'
    : 'agenda';
}

function fullDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(parseDate(value));
}

function eventTime(entry: CalendarEntry) {
  if (!entry.startsAt) return '全天';
  const format = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const start = format.format(new Date(entry.startsAt));
  return entry.endsAt ? `${start} - ${format.format(new Date(entry.endsAt))}` : start;
}

/** 右侧那行小字：每类来源最该先看到的一句，照旧客户端 ScheduleRow 的分法。 */
function metaOf(entry: CalendarEntry) {
  const meta = entry.metadata;
  switch (entry.module) {
    case 'menu': return entry.summary ?? '';
    case 'task': return entry.status === 'done' ? '已完成' : entry.status === 'skipped' ? '已跳过' : (meta.assigneeName ?? '待认领');
    case 'media': return entry.status === 'completed' ? '已看完' : entry.status === 'watching' ? '观看中' : '观影安排';
    case 'guest': return `${meta.guestCount ?? 0} 位访客`;
    case 'maintenance': return `每 ${meta.frequencyDays ?? '-'} 天`;
    case 'travel': return `${meta.completedItems ?? 0}/${meta.totalItems ?? 0} 项`;
    default: return eventTime(entry);
  }
}

/** 已搬的域走新客户端，没搬的用契约给的 targetPath 回旧版。 */
function useOpenEntry() {
  const navigate = useNavigate();
  return (entry: CalendarEntry) => {
    if (entry.module === 'menu') navigate(`/eat/kitchen?date=${entry.date}`);
    // 任务条目的 targetPath 是 /tasks?date=&taskId=：带着参数去，任务页滚到那一次并高亮（task-intent）
    else if (entry.module === 'task') navigate(toNewRoute(entry.targetPath) ?? '/schedule/tasks');
    else if (entry.module === 'calendar') return;
    else {
      const route = toNewRoute(entry.targetPath);
      if (route) navigate(route);
      else pushToast(MISSING_TARGET);
    }
  };
}

/** 一条安排的完整一行：用在「某天」的弹层和「流」视图里。 */
function EntryRow({
  entry,
  onEdit,
  onDelete,
}: {
  entry: CalendarEntry;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const open = useOpenEntry();
  const own = entry.module === 'calendar';
  const canManage = own && Boolean(entry.metadata.canManage);
  const canRemind = entry.date >= toDateStr(new Date()) && entry.status !== 'done';

  return (
    <div className="flex items-start gap-2.5 border-b border-border/70 px-4 py-3 last:border-b-0">
      <button
        type="button"
        disabled={own}
        onClick={() => open(entry)}
        className={
          'flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left transition-colors duration-150 ' +
          (own ? 'cursor-default' : 'hover:text-accent')
        }
      >
        <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${MODULE_TINT[entry.module]}`}>
          <NavIcon name={MODULE_NAV_KEY[entry.module]} size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{entry.title}</span>
            <span className="shrink-0 rounded-full bg-muted/75 px-2 py-0.5 text-[11px] text-ink-soft">{metaOf(entry)}</span>
          </span>
          {entry.module !== 'menu' && entry.summary ? (
            <span className="mt-0.5 line-clamp-2 block text-[12px] text-ink-soft">
              {entry.summary}
            </span>
          ) : null}
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        {canRemind ? (
          <Link
            to={
              `/schedule/reminders?sourceModule=${entry.module}&sourceId=${entry.sourceId}` +
              (entry.module === 'task' ? `&occurrenceDate=${entry.date}` : '')
            }
            aria-label={`提醒${entry.title}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-accent"
          >
            <NavIcon name="reminders" size={15} />
          </Link>
        ) : null}
        {canManage ? (
          <>
            <button
              type="button"
              aria-label={`编辑${entry.title}`}
              onClick={onEdit}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-accent"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="block h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16.5 4.5a2.12 2.12 0 0 1 3 3L8 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              aria-label={`删除${entry.title}`}
              onClick={onDelete}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-danger/10 hover:text-danger"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="block h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4.5 7h15M9.5 7V4.75a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7M6.75 7l.8 11.5a1.75 1.75 0 0 0 1.75 1.65h5.4a1.75 1.75 0 0 0 1.75-1.65L17.25 7" />
              </svg>
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function startOfWeek(date: Date) {
  const day = new Date(date);
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

const NO_ENTRIES: CalendarEntry[] = [];
const CALENDAR_CREATE_KEYS = ['title', 'time'] as const;

export function CalendarPage() {
  const today = toDateStr(new Date());
  const [params, setParams] = useSearchParams();
  const [fallbackView] = useState(defaultView);
  const view = (params.get('view') as View | null) ?? fallbackView;
  const isCreating = params.get('create') === '1';
  const targetDateParam = params.get('date');
  const validTargetDate = targetDateParam && isDateOnly(targetDateParam) ? targetDateParam : null;
  const [anchor, setAnchor] = useState(() => (validTargetDate ? parseDate(validTargetDate) : new Date()));
  const [dayOpen, setDayOpen] = useState<string | null>(() => (isCreating ? null : validTargetDate));
  const [consumedDate, setConsumedDate] = useState<string | null>(validTargetDate);
  if (validTargetDate && consumedDate !== validTargetDate) {
    setConsumedDate(validTargetDate);
    setAnchor(parseDate(validTargetDate));
    if (!isCreating) setDayOpen(validTargetDate);
  }
  const [form, setForm] = useState<{ key?: number; editing: CalendarEntry | null; date?: string; title?: string; time?: string } | null>(null);
  useCreateIntent((_kind, search) => {
    const draftDate = search.get('date')?.trim();
    setForm((prev) => ({
      key: (prev?.key ?? 0) + 1, editing: null,
      date: draftDate && isDateOnly(draftDate) ? draftDate : undefined,
      title: search.get('title')?.trim() || undefined, time: search.get('time')?.trim() || undefined,
    }));
  }, CALENDAR_CREATE_KEYS);
  useEffect(() => {
    if (!params.has('date')) return;
    const next = new URLSearchParams(params);
    next.delete('date');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const [deleting, setDeleting] = useState<CalendarEntry | null>(null);

  // 每种视图要的区间不一样：月看六周、周看七天、流看往后一个月
  const range = useMemo(() => {
    if (view === 'week') {
      const start = startOfWeek(anchor);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start: toDateStr(start), end: toDateStr(end) };
    }
    if (view === 'agenda') {
      const end = new Date();
      end.setDate(end.getDate() + 45);
      return { start: today, end: toDateStr(end) };
    }
    return calendarRange(startOfMonth(anchor));
  }, [view, anchor, today]);

  const entries = useCalendarEntries(range.start, range.end);
  const remove = useDeleteCalendarEvent();
  const rows = entries.data ?? NO_ENTRIES;

  const dayRows = useMemo(
    () => (dayOpen ? rows.filter((entry) => entry.date === dayOpen) : []),
    [rows, dayOpen],
  );

  const step = (offset: number) => {
    if (view === 'week') {
      const next = new Date(anchor);
      next.setDate(next.getDate() + offset * 7);
      setAnchor(next);
    } else {
      setAnchor(shiftMonth(startOfMonth(anchor), offset));
    }
  };

  const periodLabel =
    view === 'week'
      ? (() => {
          const start = startOfWeek(anchor);
          const end = new Date(start);
          end.setDate(start.getDate() + 6);
          return `${start.getMonth() + 1}.${start.getDate()} – ${end.getMonth() + 1}.${end.getDate()}`;
        })()
      : `${anchor.getFullYear()} 年 ${anchor.getMonth() + 1} 月`;

  return (
    <Page
      title="家庭日历"
      subtitle="吃饭、任务、来访、维护、出行都汇到这儿"
      actions={
        <Button className="h-9 px-3 text-[13px]" onClick={() => setForm({ editing: null })}>
          + 添加事件
        </Button>
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={view}
            onChange={(next) => {
              try {
                localStorage.setItem(VIEW_KEY, next);
              } catch {
                /* 存不下不影响这次切换 */
              }
              setParams({ view: next }, { replace: true });
            }}
            options={[
              { value: 'month' as const, label: '月' },
              { value: 'week' as const, label: '周' },
              { value: 'agenda' as const, label: '流' },
            ]}
          />
          {view === 'agenda' ? null : (
            <>
              <div className="flex items-center gap-0.5 rounded-[10px] border border-border/80 bg-surface p-0.5">
                <button
                  type="button"
                  aria-label="上一段"
                  onClick={() => step(-1)}
                  className="flex h-8 w-8 items-center justify-center rounded-[7px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink"
                >
                  ‹
                </button>
                <span className="min-w-[7.5rem] px-1 text-center text-[13px] font-semibold tabular-nums">{periodLabel}</span>
                <button
                  type="button"
                  aria-label="下一段"
                  onClick={() => step(1)}
                  className="flex h-8 w-8 items-center justify-center rounded-[7px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-ink"
                >
                  ›
                </button>
              </div>
              <Button variant="ghost" className="h-8 px-2.5 text-[13px]" onClick={() => setAnchor(new Date())}>
                回今天
              </Button>
            </>
          )}
          <span className="ml-auto rounded-full bg-muted/75 px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-ink-soft">
            共 {rows.length} 项
          </span>
        </div>
      }
    >
      <Panel>
        <QueryFrame query={entries} skeleton={<div className="p-3"><ListSkeleton rows={6} /></div>}>
          {view === 'month' ? (
          <MonthBoard
            entries={rows}
            visibleMonth={startOfMonth(anchor)}
            selectedDate={dayOpen ?? ''}
            onSelect={setDayOpen}
            onOpen={(entry) => setDayOpen(entry.date)}
          />
        ) : view === 'week' ? (
          <WeekColumns
            entries={rows}
            weekStart={startOfWeek(anchor)}
            onOpen={(entry) => setDayOpen(entry.date)}
          />
        ) : (
          <AgendaFlow entries={rows} onOpen={(entry) => setDayOpen(entry.date)} />
        )}
        </QueryFrame>
      </Panel>

      {dayOpen ? (
        <Dialog title={fullDate(dayOpen)} onClose={() => setDayOpen(null)} maxWidth={520} place="center">
          {entries.isError && entries.data === undefined ? (
            <QueryFailure onRetry={() => void entries.refetch()} />
          ) : dayRows.length ? (
            <div className="-mx-4 -my-4">
              {dayRows.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  onEdit={() => {
                    setDayOpen(null);
                    setForm({ editing: entry });
                  }}
                  onDelete={() => {
                    setDayOpen(null);
                    setDeleting(entry);
                  }}
                />
              ))}
            </div>
          ) : (
            <EmptyState emoji="🗓" title="这天还没有安排" hint="点右上角添加一个家庭事件" />
          )}
        </Dialog>
      ) : null}

      {form ? (
        <EventForm
          key={form.editing?.id ?? `new-${form.key ?? 0}`}
          date={form.date ?? dayOpen ?? today}
          editing={form.editing}
          initialTitle={form.title}
          initialTime={form.time}
          onClose={() => setForm(null)}
        />
      ) : null}

      {deleting ? (
        <Dialog
          title={`删除「${deleting.title}」`}
          onClose={() => setDeleting(null)}
          maxWidth={380}
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setDeleting(null)}>
                取消
              </Button>
              <Button
                className="flex-1 bg-danger text-on-danger"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(deleting.sourceId, {
                    onSuccess: () => {
                      pushToast(`已删除「${deleting.title}」`, undefined, 'success');
                      setDeleting(null);
                    },
                  })
                }
              >
                删除
              </Button>
            </div>
          }
        >
          <p className="text-sm text-ink-soft">删掉后不可恢复。</p>
        </Dialog>
      ) : null}
    </Page>
  );
}
