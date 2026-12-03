import { SoftLink } from './soft-link';
import { NavIcon } from './nav-icon';

/**
 * 首页顶上那一条「今天一眼看完」。
 *
 * 三项核心指标等宽并排（手机和桌面都保持三列对称，不再留出第四列的空白缺口）。
 * 数字非 0 时点亮对应语义色，为 0 时退成柔和灰——没有事才是好消息，不该抢眼。
 */
export interface TodayStat {
  key: string;
  label: string;
  value: number;
  unit: string;
  to: string;
  tone?: 'accent' | 'warm';
}

const STAT_ICON: Record<string, string> = {
  task: 'tasks',
  buy: 'shopping',
  remind: 'reminders',
};

export function TodayStats({ stats }: { stats: TodayStat[] }) {
  const cols = stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4';
  return (
    <div
      className={`surface-card grid ${cols} gap-1.5 rounded-card border border-border/80 bg-gradient-to-br from-accent-soft/50 via-surface to-warm-soft/30 p-1.5`}
    >
      {stats.map((stat) => {
        const quiet = stat.value === 0;
        const color = quiet
          ? 'text-ink-soft/85'
          : stat.tone === 'warm'
            ? 'text-warm'
            : stat.tone === 'accent'
              ? 'text-accent'
              : 'text-ink';
        const badgeTone = quiet
          ? 'bg-muted/80 text-ink-soft'
          : stat.tone === 'warm'
            ? 'tint-warm'
            : stat.tone === 'accent'
              ? 'tint-pine'
              : 'tint-amber';
        return (
          <SoftLink
            key={stat.key}
            to={stat.to}
            className="group flex min-w-0 flex-col justify-between rounded-[10px] bg-surface/65 px-3 py-2.5 transition-[background-color,box-shadow,transform] duration-150 hover:bg-surface hover:shadow-xs active:scale-[.985] sm:px-3.5 sm:py-3"
          >
            <div className="flex items-center justify-between gap-1.5">
              <p className="flex min-w-0 items-baseline gap-1">
                <span className={`text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums sm:text-[28px] ${color}`}>
                  {stat.value}
                </span>
                <span className="text-[12px] text-ink-soft">{stat.unit}</span>
              </p>
              <span
                aria-hidden="true"
                className={`hidden size-7 shrink-0 place-items-center rounded-[8px] sm:grid ${badgeTone}`}
              >
                <NavIcon name={STAT_ICON[stat.key] ?? 'today'} size={15} />
              </span>
            </div>
            <p className="mt-1.5 flex items-center gap-1 truncate text-[12px] font-medium text-ink-soft group-hover:text-ink">
              <span className="truncate">{stat.label}</span>
              <span aria-hidden="true" className="text-[11px] opacity-0 transition-opacity duration-150 group-hover:opacity-70">
                ›
              </span>
            </p>
          </SoftLink>
        );
      })}
    </div>
  );
}
