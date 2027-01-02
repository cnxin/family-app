import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCreateIntent } from '../lib/create-intent';
import type { HouseholdReminder, ReminderSourceModule, ReminderStatus } from '@family/contracts';
import {
  ReminderForm,
  type ReminderPreset,
  SOURCE_LABEL,
  formatSourceSchedule,
} from '../components/reminder-form';
import { NavIcon, domainTint } from '../components/nav-icon';
import { MemberAvatar } from '../components/visuals';
import {
  useCancelReminder,
  useMembers,
  useReminderSources,
  useReminders,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { pushToast } from '../lib/toast';
import { MISSING_TARGET, toNewRoute } from '../lib/routes';
import { QueryFrame } from '../components/query-state';
import { Button, Dialog, EmptyState, Page, Panel, Segmented } from '../components/ui';
import { ListSkeleton } from '../components/skeleton';

function shiftDays(days: number) {
  const date = new Date(Date.now() + days * 86_400_000);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function formatRemindAt(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

const STATUS_LABEL: Record<ReminderStatus, string> = {
  scheduled: '待提醒',
  sent: '已发送',
  cancelled: '已取消',
};

const SOURCE_NAV_ICON: Record<ReminderSourceModule, string> = {
  menu: 'kitchen',
  task: 'tasks',
  calendar: 'calendar',
  poll: 'polls',
  maintenance: 'assets',
  travel: 'travel',
};

function ReminderRow({
  reminder,
  onEdit,
  onCancel,
}: {
  reminder: HouseholdReminder;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const navigate = useNavigate();
  const source = reminder.source;
  const manageable = reminder.status === 'scheduled' && reminder.canManage;
  const iconName = SOURCE_NAV_ICON[reminder.sourceModule];

  // 菜单、日历直接去对应页；任务带着 targetPath 的 taskId / date 去（任务页高亮那一次）；其余来源用 targetPath 经 toNewRoute 换成新路径
  const open = () => {
    if (!source) return;
    if (source.module === 'menu') navigate(`/eat/kitchen?date=${source.date ?? ''}`);
    else if (source.module === 'task') navigate(toNewRoute(source.targetPath) ?? '/schedule/tasks');
    else if (source.module === 'calendar') navigate('/schedule/calendar');
    else {
      const route = toNewRoute(source.targetPath);
      if (route) navigate(route);
      else pushToast(MISSING_TARGET);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/80 px-4 py-3 transition-colors duration-150 last:border-b-0 hover:bg-muted/35">
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${domainTint(iconName)}`}>
        <NavIcon name={iconName} size={17} />
      </span>

      <button
        type="button"
        disabled={!source}
        onClick={open}
        className="min-w-[9rem] flex-1 text-left"
      >
        <span className="block truncate text-sm font-medium">
          {source?.title ?? '原事项已不可用'}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
          {SOURCE_LABEL[reminder.sourceModule]} ·{' '}
          {source ? formatSourceSchedule(source) : '来源已删除'}
        </span>
      </button>

      <span className="shrink-0 text-right">
        <span className="block text-[13px] font-medium tabular-nums">
          {formatRemindAt(reminder.remindAt)}
        </span>
        <span className="mt-0.5 flex items-center justify-end gap-1.5 text-[12px] text-ink-soft">
          <span className="flex">
            {reminder.recipients.slice(0, 4).map((one, index) => (
              <span
                key={one.id}
                style={{ marginLeft: index ? -6 : 0 }}
                className="inline-flex rounded-full ring-2 ring-surface"
              >
                <MemberAvatar avatar={one.member.avatarEmoji} fallback={one.member.name.slice(0, 1)} size="xs" />
              </span>
            ))}
          </span>
          <span className="max-w-[9rem] truncate">
            {reminder.recipients.map((one) => one.member.name).join('、')}
          </span>
        </span>
      </span>

      <span
        className={
          'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ' +
          (reminder.status === 'scheduled'
            ? 'bg-accent-soft text-accent'
            : reminder.status === 'sent'
              ? 'bg-warm-soft text-warm'
              : 'bg-muted text-ink-soft')
        }
      >
        {STATUS_LABEL[reminder.status]}
      </span>

      <span className="flex w-[68px] shrink-0 justify-end gap-0.5">
        {manageable ? (
          <>
            <button
              type="button"
              aria-label={`编辑提醒${source?.title ?? ''}`}
              onClick={onEdit}
              className="flex size-8 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-accent"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="block shrink-0">
                <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              aria-label={`取消提醒${source?.title ?? ''}`}
              onClick={onCancel}
              className="flex size-8 items-center justify-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-danger"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="block shrink-0">
                <path d="M4 7h16M9.5 7V4.75A1.25 1.25 0 0 1 10.75 3.5h2.5a1.25 1.25 0 0 1 1.25 1.25V7M6.5 7l.8 11.5a1.75 1.75 0 0 0 1.74 1.62h5.92a1.75 1.75 0 0 0 1.74-1.62L17.5 7" />
              </svg>
            </button>
          </>
        ) : null}
      </span>
    </div>
  );
}

export function RemindersPage() {
  const { session } = useAuth();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<ReminderStatus | 'all'>('scheduled');
  const [editing, setEditing] = useState<HouseholdReminder | null>(null);
  const [preset, setPreset] = useState<ReminderPreset | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  useCreateIntent(
    (_kind, searchParams) => {
      const q = searchParams.get('q')?.trim() || undefined;
      const date = searchParams.get('date')?.trim() || undefined;
      const time = searchParams.get('time')?.trim() || undefined;
      setEditing(null);
      setPreset(q || date || time ? { query: q, date, time } : null);
      setFormOpen(true);
    },
    ['q', 'date', 'time'],
  );
  const [cancelling, setCancelling] = useState<HouseholdReminder | null>(null);

  const list = useReminders('all');
  const members = useMembers();
  const sources = useReminderSources(shiftDays(0), shiftDays(370));
  const cancel = useCancelReminder();

  // 日历那边的小铃铛带着来源参数跳过来，直接把表单开好、事项选好
  const deepKey = useMemo(() => {
    const module = params.get('sourceModule');
    const sourceId = params.get('sourceId');
    if (!module || !sourceId) return null;
    return `${module}:${sourceId}:${params.get('occurrenceDate') ?? ''}`;
  }, [params]);

  const [consumedKey, setConsumedKey] = useState<string | null>(null);
  if (deepKey && consumedKey !== deepKey) {
    setConsumedKey(deepKey);
    setEditing(null);
    setFormOpen(true);
  }

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setPreset(null);
    if (deepKey) setParams({}, { replace: true });
  };

  const rows = useMemo(() => {
    const all = list.data ?? [];
    const matched = filter === 'all' ? all : all.filter((one) => one.status === filter);
    // 待提醒按时间正序（最近的先到），其余按时间倒序（最近发生的在上面）
    return [...matched].sort((a, b) =>
      filter === 'scheduled'
        ? a.remindAt.localeCompare(b.remindAt)
        : b.remindAt.localeCompare(a.remindAt),
    );
  }, [list.data, filter]);

  const pending = (list.data ?? []).filter((one) => one.status === 'scheduled').length;

  return (
    <Page
      title="提醒中心"
      subtitle={pending ? `还有 ${pending} 条待提醒` : '到点会推给指定的家人'}
      actions={
        <Button
          className="h-9 rounded-full px-3.5 text-[13px]"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          + 新建提醒
        </Button>
      }
      toolbar={
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'scheduled' as const, label: '待提醒' },
            { value: 'sent' as const, label: '已发送' },
            { value: 'cancelled' as const, label: '已取消' },
            { value: 'all' as const, label: '全部' },
          ]}
        />
      }
    >
      <Panel title={`${rows.length} 条`}>
        <QueryFrame query={list} skeleton={<div className="p-3"><ListSkeleton rows={3} /></div>}>
          {rows.length === 0 ? (
          <EmptyState
            emoji="🔔"
            title={filter === 'scheduled' ? '没有待提醒的事' : '这一类没有记录'}
            hint="日历里每条安排右边的铃铛也能直接建提醒"
          />
        ) : (
          rows.map((reminder) => (
            <ReminderRow
              key={reminder.id}
              reminder={reminder}
              onEdit={() => {
                setEditing(reminder);
                setFormOpen(true);
              }}
              onCancel={() => setCancelling(reminder)}
            />
          ))
        )}
        </QueryFrame>
      </Panel>

      {formOpen ? (
        <ReminderForm
          key={editing?.id ?? deepKey ?? (preset ? `${preset.query ?? ''}:${preset.date ?? ''}:${preset.time ?? ''}` : 'new')}
          editing={editing}
          initialKey={editing ? null : deepKey}
          preset={editing ? null : preset}
          sources={sources.data ?? []}
          members={members.data ?? []}
          meId={session?.member.id}
          onClose={closeForm}
        />
      ) : null}

      {cancelling ? (
        <Dialog
          title="取消这条提醒"
          onClose={() => setCancelling(null)}
          maxWidth={380}
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setCancelling(null)}>
                先留着
              </Button>
              <Button
                className="flex-1"
                disabled={cancel.isPending}
                onClick={() =>
                  cancel.mutate(cancelling.id, {
                    onSuccess: () => {
                      pushToast('提醒已取消', undefined, 'success');
                      setCancelling(null);
                    },
                  })
                }
              >
                取消提醒
              </Button>
            </div>
          }
        >
          <p className="text-sm text-ink-soft">
            取消后不会再推送，记录仍留在「已取消」里，原事项不受影响。
          </p>
        </Dialog>
      ) : null}
    </Page>
  );
}
