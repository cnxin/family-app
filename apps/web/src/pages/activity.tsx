import { useState } from 'react';
import type { HouseholdActivity } from '@family/contracts';
import {
  activityDayLabel,
  activityTimeLabel,
  useActivities,
} from '../lib/queries';
import { toNewRoute } from '../lib/routes';
import { NavIcon, domainTint } from '../components/nav-icon';
import { SoftLink } from '../components/soft-link';
import { MemberAvatar } from '../components/visuals';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { EmptyState, Page, Panel, Segmented } from '../components/ui';

type Scope = 'all' | 'members' | 'menus';

const NO_ACTIVITIES: HouseholdActivity[] = [];

function activityIconName(module: string): string {
  switch (module) {
    case 'member':
    case 'members':
      return 'members';
    case 'menu':
    case 'menus':
    case 'kitchen':
      return 'kitchen';
    case 'recipe':
    case 'recipes':
      return 'recipes';
    case 'shopping':
      return 'shopping';
    case 'task':
    case 'tasks':
      return 'tasks';
    case 'calendar':
      return 'calendar';
    case 'reminder':
    case 'reminders':
      return 'reminders';
    case 'poll':
    case 'polls':
      return 'polls';
    case 'inventory':
      return 'inventory';
    case 'asset':
    case 'assets':
      return 'assets';
    case 'finance':
      return 'finance';
    case 'points':
      return 'points';
    case 'guest':
    case 'guests':
      return 'guests';
    case 'media':
      return 'media';
    case 'travel':
      return 'travel';
    case 'memory':
    case 'memories':
      return 'memories';
    case 'knowledge':
      return 'knowledge';
    case 'smart_home':
    case 'smart-home':
      return 'smart-home';
    default:
      return 'activity';
  }
}

/** 一天一组，组内保持后端给的时间倒序。 */
function groupByDay(rows: HouseholdActivity[]) {
  const groups: { key: string; title: string; items: HouseholdActivity[] }[] = [];
  for (const activity of rows) {
    const date = new Date(activity.occurredAt);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(activity);
    else groups.push({ key, title: activityDayLabel(activity.occurredAt), items: [activity] });
  }
  return groups;
}

function Row({ activity }: { activity: HouseholdActivity }) {
  // 后端写的 targetPath 还是旧的一层路径，用 toNewRoute 换成新路径；换不出来就只显示、不给链接
  const target = toNewRoute(activity.targetPath);
  const iconName = activityIconName(String(activity.module));

  const body = (
    <>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${domainTint(iconName)}`}>
        <NavIcon name={iconName} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium">{activity.summary}</p>
        {activity.detail ? (
          <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-ink-soft">{activity.detail}</p>
        ) : null}
        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-soft">
          <MemberAvatar avatar={activity.actor.avatarEmoji} size="xs" />
          <span>{activity.actor.name} · {activityTimeLabel(activity.occurredAt)}</span>
        </p>
      </div>
    </>
  );

  const className = 'flex items-start gap-3 px-4 py-3 transition-colors duration-150';

  if (target) {
    return (
      <SoftLink to={target} className={`${className} hover:bg-muted/40`}>
        {body}
      </SoftLink>
    );
  }
  return <div className={className}>{body}</div>;
}

export function ActivityPage() {
  const [scope, setScope] = useState<Scope>('all');
  const list = useActivities(scope);
  const groups = groupByDay(list.data ?? NO_ACTIVITIES);

  return (
    <Page
      title="家庭动态"
      subtitle="家里最近都发生了什么"
      toolbar={
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'all' as const, label: '全部' },
            { value: 'members' as const, label: '成员' },
            { value: 'menus' as const, label: '菜单' },
          ]}
        />
      }
    >
      <Panel className="bg-muted/20 p-3.5">
        <QueryFrame query={list} skeleton={<ListSkeleton rows={5} />}>
          {groups.length === 0 ? (
          <EmptyState emoji="🕘" title="还没有动态" hint="家里人做点什么，这儿就会有记录" />
        ) : (
          <div className="flex flex-col gap-3.5">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-1.5 px-1 text-[12px] font-semibold tracking-wide text-ink-soft">{group.title}</h2>
                <div className="surface-card overflow-hidden rounded-card border border-border bg-surface">
                  {group.items.map((activity, index) => (
                    <div
                      key={activity.id}
                      className={index ? 'border-t border-border/80' : ''}
                    >
                      <Row activity={activity} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
        </QueryFrame>
      </Panel>
    </Page>
  );
}
