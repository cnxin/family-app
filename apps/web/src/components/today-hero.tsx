import { SoftLink } from './soft-link';

/**
 * 方案 B「清风画册」首页顶部工具栏：
 * 左侧极简横向情景筛选条（默认「总览」），右侧轻巧状态胶囊（为 0 自动静默，不再用 0 抢眼）。
 */
export type TodayFilter = 'all' | 'meals' | 'devices' | 'tasks' | 'attention';

export interface TodayStat {
  key: string;
  label: string;
  value: number;
  unit: string;
  to: string;
  tone?: 'accent' | 'warm';
}

const DOT_COLOR = {
  accent: 'bg-accent',
  warm: 'bg-warm',
  neutral: 'bg-ink-soft',
} as const;

export function TodayStats({ stats }: { stats: TodayStat[] }) {
  const active = stats.filter((stat) => stat.value > 0);
  if (!active.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {active.map((stat) => (
        <SoftLink
          key={stat.key}
          to={stat.to}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/55 bg-surface/82 px-3 py-1 text-[12px] font-medium text-ink shadow-[0_2px_8px_oklch(0.2_0.01_240/0.03)] backdrop-blur-md transition-[background-color,transform] duration-150 hover:bg-surface active:scale-[.97]"
        >
          <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${DOT_COLOR[stat.tone ?? 'neutral']}`} />
          <span className="font-semibold tabular-nums">{stat.value}</span>
          <span>
            {stat.unit}
            {stat.label.replace(/^今天/, '')}
          </span>
        </SoftLink>
      ))}
    </div>
  );
}

export function TodayToolbar({
  filter,
  onFilter,
  attentionCount,
  stats,
}: {
  filter: TodayFilter;
  onFilter: (next: TodayFilter) => void;
  attentionCount: number;
  stats: TodayStat[];
}) {
  const tabs: { id: TodayFilter; label: string }[] = [
    { id: 'all', label: '总览' },
    { id: 'meals', label: '三餐' },
    { id: 'devices', label: '设备' },
    { id: 'tasks', label: '待办' },
    ...(attentionCount > 0 ? [{ id: 'attention' as const, label: `留意 ${attentionCount}` }] : []),
  ];
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <nav aria-label="首页视图筛选" className="no-scrollbar -mx-1 flex items-center gap-5 overflow-x-auto px-1">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => onFilter(tab.id)}
              className={
                'relative shrink-0 whitespace-nowrap pb-2 text-[14px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ' +
                (active ? 'font-bold text-ink' : 'font-medium text-ink-soft hover:text-ink')
              }
            >
              {tab.label}
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-1/2 h-[2.5px] w-4 -translate-x-1/2 rounded-full bg-ink"
                />
              ) : null}
            </button>
          );
        })}
      </nav>
      <TodayStats stats={stats} />
    </div>
  );
}
