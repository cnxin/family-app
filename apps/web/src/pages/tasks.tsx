import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { isDateOnly } from '@family/shared';
import type { TaskOccurrence } from '@family/contracts';
import { useCreateIntent } from '../lib/create-intent';
import { useTaskIntent } from '../lib/task-intent';
import {
  TASK_RECURRENCE_SHORT,
  filterTaskOccurrences,
  formatTaskRecurrenceBadge,
  type TaskListFilter,
} from '../lib/task-filters';
import { useAuth } from '../lib/auth';
import { useHouseholdToday } from '../lib/use-household-today';
import {
  shiftDays,
  useCreateTask,
  useMembers,
  useTaskRange,
  useUpdateOccurrence,
} from '../lib/queries';
import { TaskAssignee } from '../components/task-assignee';
import { TaskDetail } from '../components/task-detail';
import { QueryFrame } from '../components/query-state';
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  Input,
  Page,
  Panel,
  SectionTitle,
  Segmented,
  selectClass,
} from '../components/ui';
import { ListSkeleton } from '../components/skeleton';

type Recurrence = 'once' | 'daily' | 'weekly' | 'monthly';
const TASK_CREATE_KEYS = ['title', 'startsOn', 'recurrence'] as const;

export function TasksPage() {
  const { session } = useAuth();
  const manager = session?.member.role === 'owner' || session?.member.role === 'admin';
  const currentMemberId = session?.member.id;
  const today = useHouseholdToday();
  // 显示范围：今天起两周；深链的 date 只在这个范围里才当首选
  const lastDay = shiftDays(today, 13);
  const range = useTaskRange(today, lastDay);
  const members = useMembers();
  const update = useUpdateOccurrence();
  const create = useCreateTask();

  const [title, setTitle] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [pickedStartsOn, setPickedStartsOn] = useState<string | null>(null);
  const [recurrence, setRecurrence] = useState<Recurrence>('once');
  const [assigneeId, setAssigneeId] = useState('');
  const [pointsText, setPointsText] = useState('');
  const [filter, setFilter] = useState<TaskListFilter>('all');
  const [focusSeq, setFocusSeq] = useState(0);
  const [detail, setDetail] = useState<TaskOccurrence | null>(null);

  const startsOn = pickedStartsOn ?? today;
  const parsedPoints = pointsText.trim() ? Number(pointsText.trim()) : 0;
  const validPoints =
    !manager || (Number.isInteger(parsedPoints) && parsedPoints >= 0 && parsedPoints <= 10000);
  const hasCustomOptions =
    startsOn !== today || recurrence !== 'once' || assigneeId !== '' || (manager && parsedPoints > 0);

  function resetDraftOptions() {
    setPickedStartsOn(null);
    setRecurrence('once');
    setAssigneeId('');
    setPointsText('');
  }

  useCreateIntent((_kind, search) => {
    const nextTitle = search.get('title')?.trim();
    const nextStart = search.get('startsOn')?.trim();
    const nextRec = search.get('recurrence')?.trim() as Recurrence | undefined;
    if (nextTitle) setTitle(nextTitle);
    setPickedStartsOn(nextStart && isDateOnly(nextStart) && nextStart !== today ? nextStart : null);
    setRecurrence(
      nextRec && ['once', 'daily', 'weekly', 'monthly'].includes(nextRec) ? nextRec : 'once',
    );
    setFocusSeq((n) => n + 1);
  }, TASK_CREATE_KEYS);

  useEffect(() => {
    if (!focusSeq) return;
    const node = document.getElementById('task-create');
    node?.scrollIntoView({ block: 'center' });
    node?.focus();
  }, [focusSeq]);

  // ?task=<id>（留意卡）或 ?taskId=<id>&date=<d>（通知、日历、提醒、动态）：滚到那一次并高亮 2 秒。
  const highlighted = useTaskIntent(
    range.data,
    (range.data !== undefined && !range.isFetching) || range.isError,
    today,
    lastDay,
  );

  const allItems = useMemo(() => range.data ?? [], [range.data]);
  const mineCount = useMemo(
    () => allItems.filter((item) => currentMemberId && item.assigneeId === currentMemberId).length,
    [allItems, currentMemberId],
  );
  const pendingCount = useMemo(
    () => allItems.filter((item) => item.status === 'pending').length,
    [allItems],
  );
  const visibleItems = useMemo(
    () => filterTaskOccurrences(allItems, filter, currentMemberId, highlighted),
    [allItems, filter, currentMemberId, highlighted],
  );

  const byDate = useMemo(() => {
    const grouped = new Map<string, TaskOccurrence[]>();
    for (const item of visibleItems) {
      const bucket = grouped.get(item.dueDate) ?? [];
      bucket.push(item);
      grouped.set(item.dueDate, bucket);
    }
    return grouped;
  }, [visibleItems]);

  const assigneeName = useMemo(
    () => (members.data ?? []).find((member) => member.id === assigneeId)?.name ?? null,
    [members.data, assigneeId],
  );

  async function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !validPoints) return;
    await create.mutateAsync({
      title: trimmed,
      startsOn,
      recurrence,
      ...(assigneeId ? { defaultAssigneeId: assigneeId } : {}),
      ...(manager && parsedPoints > 0 ? { rewardPoints: parsedPoints } : {}),
    });
    setTitle('');
    resetDraftOptions();
    setOptionsOpen(false);
  }

  return (
    <Page
      title="家庭任务"
      subtitle="未来两周的安排"
      toolbar={
        <div className="flex flex-col gap-2.5">
          <form onSubmit={add} className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Input
                id="task-create"
                value={title}
                placeholder="加一件今天要做的事"
                aria-label="任务内容"
                onChange={(event) => setTitle(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                data-task-options-toggle
                aria-expanded={optionsOpen}
                onClick={() => setOptionsOpen((open) => !open)}
                className={
                  'shrink-0 px-3 text-[13px] ' +
                  (hasCustomOptions ? 'border-accent/45 bg-accent-soft/45 text-accent' : '')
                }
              >
                {optionsOpen ? '收起选项' : '更多选项'}
              </Button>
              <Button
                type="submit"
                disabled={!title.trim() || !validPoints || create.isPending}
                className="shrink-0"
              >
                {create.isPending ? '添加中…' : '添加'}
              </Button>
            </div>

            {optionsOpen ? (
              <div
                data-task-create-options
                className="grid grid-cols-2 gap-2 rounded-xl border border-border/75 bg-muted/35 p-2.5 sm:grid-cols-4"
              >
                <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                  <span>重复周期</span>
                  <select
                    aria-label="重复周期"
                    value={recurrence}
                    onChange={(event) => setRecurrence(event.target.value as Recurrence)}
                    className={`${selectClass} h-9 w-full text-[13px]`}
                  >
                    <option value="once">单次</option>
                    <option value="daily">每天</option>
                    <option value="weekly">每周</option>
                    <option value="monthly">每月</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                  <span>开始日期</span>
                  <input
                    type="date"
                    aria-label="开始日期"
                    value={startsOn}
                    onChange={(event) =>
                      setPickedStartsOn(
                        event.target.value && event.target.value !== today
                          ? event.target.value
                          : null,
                      )
                    }
                    className="h-9 w-full rounded-[10px] border border-border/85 bg-surface px-2.5 text-[13px] text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                  <span>指派给</span>
                  <select
                    aria-label="指派给"
                    value={assigneeId}
                    onChange={(event) => setAssigneeId(event.target.value)}
                    className={`${selectClass} h-9 w-full text-[13px]`}
                  >
                    <option value="">不指派（大家认领）</option>
                    {(members.data ?? []).map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </label>
                {manager ? (
                  <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                    <span>完成积分</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10000}
                      aria-label="完成积分"
                      placeholder="0（不奖励）"
                      value={pointsText}
                      onChange={(event) => setPointsText(event.target.value)}
                      className="h-9 text-[13px]"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}
          </form>

          {hasCustomOptions ? (
            <p data-task-draft-plan className="flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
              <span>
                预设：{TASK_RECURRENCE_SHORT[recurrence]}，{startsOn === today ? '今天' : startsOn}开始
                {assigneeName ? `，指派给${assigneeName}` : ''}
                {manager && parsedPoints > 0 ? `，+${parsedPoints} 积分` : ''}
              </span>
              <button type="button" className="text-accent hover:underline" onClick={resetDraftOptions}>
                改为今天单次
              </button>
            </p>
          ) : null}

          {!validPoints ? (
            <p role="alert" className="text-[12.5px] text-danger">
              积分要是 0 到 10000 的整数
            </p>
          ) : null}
          {create.isError ? (
            <p role="alert" className="text-[13px] text-danger">
              没加上：{(create.error as Error).message}
            </p>
          ) : null}

          {allItems.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented<TaskListFilter>
                label="任务筛选"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `全部 (${allItems.length})` },
                  { value: 'mine', label: `我的 (${mineCount})` },
                  { value: 'pending', label: `只看未做 (${pendingCount})` },
                ]}
              />
            </div>
          ) : null}
        </div>
      }
    >
      <Panel title={`${visibleItems.length} 项`} className="bg-muted/20">
        <QueryFrame query={range} skeleton={<div className="p-3.5"><ListSkeleton rows={5} /></div>}>
          {allItems.length === 0 ? (
            <EmptyState emoji="📋" title="这两周还没有任务" hint="在上面的输入框加一件" />
          ) : byDate.size === 0 ? (
            <EmptyState
              emoji="✨"
              title={filter === 'mine' ? '这两周没有指派给你的任务' : '这两周的任务都做完了'}
              hint="切回「全部」可以查看完整安排"
            />
          ) : (
            // 宽屏一列会把右边空出来，日期分组排两列
            <div className="grid gap-x-5 p-3.5 lg:grid-cols-2 lg:items-start">
              {[...byDate.entries()].map(([date, items]) => {
                const doneCount = items.filter((one) => one.status === 'done').length;
                return (
                  <section key={date} className="mb-4 last:mb-0">
                    <SectionTitle
                      right={
                        <span className="text-[11.5px] font-medium tabular-nums text-ink-soft">
                          {doneCount}/{items.length} 已完成
                        </span>
                      }
                    >
                      {date === today ? '今天' : date === shiftDays(today, 1) ? '明天' : date}
                    </SectionTitle>
                    <Card className="overflow-hidden">
                      {items.map((item, index) => {
                        const recurrenceBadge = formatTaskRecurrenceBadge(
                          item.task.recurrence,
                          item.task.repeatInterval,
                        );
                        return (
                          <div
                            key={item.id}
                            data-task-occurrence={item.id}
                            data-highlighted={highlighted === item.id || undefined}
                            className={`flex min-h-[52px] items-center gap-3 px-4 py-2.5 transition-colors duration-300 ease-out hover:bg-muted/30 ${
                              index ? 'border-t border-border/70' : ''
                            } ${highlighted === item.id ? 'bg-accent-soft' : ''}`}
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
                                'min-h-11 min-w-0 flex-1 truncate rounded-md text-left text-[14.5px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ' +
                                (item.status === 'done' ? 'font-normal text-ink-soft line-through' : 'text-ink')
                              }
                            >
                              {item.task.title}
                            </button>
                            {recurrenceBadge ? (
                              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                {recurrenceBadge}
                              </span>
                            ) : null}
                            {item.task.rewardPoints > 0 ? (
                              <span
                                className={
                                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ' +
                                  (item.pointsAwarded
                                    ? 'bg-accent-soft text-accent'
                                    : 'bg-warm-soft/80 text-warm')
                                }
                              >
                                {item.pointsAwarded
                                  ? `已发 +${item.task.rewardPoints}`
                                  : item.status === 'done' && item.pointsApprovalStatus === 'pending'
                                    ? `待确认 +${item.task.rewardPoints}`
                                    : `+${item.task.rewardPoints}`}
                              </span>
                            ) : null}
                            {session ? <TaskAssignee item={item} member={session.member} /> : null}
                          </div>
                        );
                      })}
                    </Card>
                  </section>
                );
              })}
            </div>
          )}
        </QueryFrame>
      </Panel>
      {detail ? <TaskDetail item={detail} onClose={() => setDetail(null)} /> : null}
    </Page>
  );
}
