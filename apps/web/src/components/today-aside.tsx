import type { HouseholdActivity, HouseholdReminder, ShoppingItem } from '@family/contracts';
import { activityTimeLabel, useCheckShoppingItem } from '../lib/queries';
import { toNewRoute } from '../lib/routes';
import { pushToast } from '../lib/toast';
import { QueryFailure, StaleNotice, queryPhase } from './query-state';
import { Skeleton } from './skeleton';
import { Checkbox, Panel } from './ui';
import { SoftLink } from './soft-link';
import { MemberAvatar } from './visuals';

type Phase = ReturnType<typeof queryPhase>;

function clock(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

function More({ to, children }: { to: string; children: string }) {
  return (
    <SoftLink to={to} className="shrink-0 text-[13px] font-medium text-accent hover:underline">
      {children} <span aria-hidden="true">›</span>
    </SoftLink>
  );
}

export function reminderTargetHref(reminder: Pick<HouseholdReminder, 'source'>): string | null {
  const source = reminder.source;
  if (!source) return null;
  if (source.module === 'menu') return `/eat/kitchen?date=${encodeURIComponent(source.date ?? '')}`;
  if (source.module === 'task') return toNewRoute(source.targetPath) ?? '/schedule/tasks';
  if (source.module === 'calendar') return '/schedule/calendar';
  return toNewRoute(source.targetPath);
}

const row = 'flex items-center gap-2.5 border-b border-border/45 px-5 py-3 last:border-b-0';

/** 今天还没到点的提醒，按时间排；点一行直接跳去对应的菜单、任务、日程或出行事项。 */
export function TodayReminders({
  items,
  timeZone,
  phase = 'ready',
  onRetry,
}: {
  items: HouseholdReminder[];
  timeZone?: string;
  phase?: Phase;
  onRetry?: () => void;
}) {
  return (
    <Panel
      grow={false}
      title={`待提醒${items.length ? ` · ${items.length}` : ''}`}
      right={<More to="/schedule/reminders">全部</More>}
    >
      {phase === 'pending' ? (
        <div className="px-3.5 py-3"><Skeleton className="h-4 w-1/2" /></div>
      ) : phase === 'failed' ? (
        <QueryFailure onRetry={() => onRetry?.()} />
      ) : (
        <>
      {phase === 'stale' ? <StaleNotice onRetry={onRetry} /> : null}
      {items.length ? (
        items.slice(0, 5).map((one) => {
          const target = reminderTargetHref(one);
          const content = (
            <>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[12px] font-medium tabular-nums">
                {clock(one.remindAt, timeZone)}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px]">
                {one.source?.title ?? '原事项已不可用'}
              </span>
              {target ? (
                <span aria-hidden="true" className="shrink-0 text-[13px] text-ink-soft/75">
                  ›
                </span>
              ) : null}
            </>
          );
          return target ? (
            <SoftLink
              key={one.id}
              to={target}
              data-today-reminder={one.id}
              className={`${row} transition-colors duration-150 hover:bg-muted/45`}
            >
              {content}
            </SoftLink>
          ) : (
            <div key={one.id} data-today-reminder={one.id} className={row}>
              {content}
            </div>
          );
        })
      ) : (
        <p className="px-3.5 py-4 text-[13px] text-ink-soft">今天没有要提醒的事</p>
      )}
        </>
      )}
    </Panel>
  );
}

export function TodayShopping({
  items,
  phase = 'ready',
  onRetry,
}: {
  items: ShoppingItem[];
  phase?: Phase;
  onRetry?: () => void;
}) {
  const check = useCheckShoppingItem();
  return (
    <Panel
      grow={false}
      title={`要买的${items.length ? ` · ${items.length}` : ''}`}
      right={<More to="/house/shopping">购物清单</More>}
    >
      {phase === 'pending' ? (
        <div className="px-3.5 py-3"><Skeleton className="h-4 w-1/2" /></div>
      ) : phase === 'failed' ? (
        <QueryFailure onRetry={() => onRetry?.()} />
      ) : (
        <>
      {phase === 'stale' ? <StaleNotice onRetry={onRetry} /> : null}
      {items.length ? (
        items.slice(0, 6).map((item) => {
          const name = item.ingredient?.name ?? item.customName ?? '未知';
          return (
            <div key={item.id} data-today-shopping-item={item.id} className={row}>
              <Checkbox
                checked={item.checked}
                disabled={check.isPending}
                label={`勾选${name}`}
                onChange={() => {
                  navigator.vibrate?.(8);
                  check.mutate(
                    { id: item.id, checked: !item.checked },
                    { onSuccess: () => pushToast(`已买「${name}」`, undefined, 'success') },
                  );
                }}
              />
              <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
              {item.totalQty ? (
                <span className="shrink-0 text-[12px] tabular-nums text-ink-soft">
                  {Number(item.totalQty)} {item.unit ?? ''}
                </span>
              ) : null}
            </div>
          );
        })
      ) : (
        <p className="px-3.5 py-4 text-[13px] text-ink-soft">今天没有要买的</p>
      )}
        </>
      )}
    </Panel>
  );
}

/**
 * 「家里最近」——首页原来全是待办清单，看着像个任务系统。
 * 这一块放的是家里人刚刚干了什么，是这页唯一一块「不需要你做任何事」的内容。
 */
export function TodayActivity({ items }: { items: HouseholdActivity[] }) {
  return (
    <Panel title="家里最近" right={<More to="/life/activity">全部动态</More>}>
      {items.length ? (
        items.slice(0, 8).map((one) => {
          const target = toNewRoute(one.targetPath);
          const body = (
            <>
              <MemberAvatar avatar={one.actor.avatarEmoji} fallback={one.actor.name.slice(0, 1)} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{one.summary}</span>
                <span className="block text-[11.5px] text-ink-soft">
                  {one.actor.name} · {activityTimeLabel(one.occurredAt)}
                </span>
              </span>
            </>
          );
          return target ? (
            <SoftLink key={one.id} to={target} className={`${row} hover:bg-muted`}>
              {body}
            </SoftLink>
          ) : (
            <div key={one.id} className={row}>
              {body}
            </div>
          );
        })
      ) : (
        <p className="px-3.5 py-4 text-[13px] text-ink-soft">还没有动静</p>
      )}
    </Panel>
  );
}
