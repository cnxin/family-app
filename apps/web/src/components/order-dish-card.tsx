import { Link } from 'react-router-dom';
import type { Dish, MealType } from '@family/contracts';
import { MEAL_TYPES } from '@family/contracts';
import { MEAL_LABELS, shiftDays } from '../lib/queries';
import { PendingShareRequests } from './pending-share-requests';
import { DishVisual } from './visuals';

export function upcomingSaturday(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  const day = dt.getDay();
  const delta = day === 6 ? 0 : day === 0 ? 6 : 6 - day;
  return shiftDays(today, delta);
}

export function OrderToolbar({
  date,
  mealType,
  today,
  tomorrow,
  weekend,
  orderedCount,
  yesterdayCount,
  tomorrowCount,
  locked,
  onSetTarget,
}: {
  date: string;
  mealType: MealType;
  today: string;
  tomorrow: string;
  weekend: string;
  orderedCount: number;
  yesterdayCount: number;
  tomorrowCount: number;
  locked: boolean;
  onSetTarget: (date: string, mealType: MealType) => void;
}) {
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="选择日期"
          value={date}
          onChange={(event) => event.target.value && onSetTarget(event.target.value, mealType)}
          className="h-9 rounded-full border border-border/65 bg-surface px-3 text-[13px] text-ink shadow-2xs hover:border-border focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
        <div className="flex items-center gap-1">
          {[
            { label: '今天', value: today },
            { label: '明天', value: tomorrow },
            ...(weekend !== today && weekend !== tomorrow ? [{ label: '周六', value: weekend }] : []),
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              aria-pressed={date === preset.value}
              onClick={() => onSetTarget(preset.value, mealType)}
              className={
                'h-9 rounded-full border px-3 text-[12.5px] font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[.97] ' +
                (date === preset.value
                  ? 'border-transparent bg-cta text-on-cta'
                  : 'border-border/65 bg-surface text-ink-soft hover:bg-muted/70 hover:text-ink')
              }
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 rounded-full border border-border/55 bg-muted/80 p-1">
          {MEAL_TYPES.map((value) => (
            <button
              key={value}
              type="button"
              aria-label={MEAL_LABELS[value]}
              aria-pressed={mealType === value}
              onClick={() => onSetTarget(date, value)}
              className={
                'rounded-full px-3.5 py-1.5 text-[13px] transition-[background-color,color,box-shadow] duration-150 ' +
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ' +
                (mealType === value
                  ? 'bg-surface font-semibold text-ink shadow-xs'
                  : 'text-ink-soft hover:text-ink')
              }
            >
              {MEAL_LABELS[value]}
              {mealType === value && orderedCount > 0 ? (
                <span aria-hidden="true" className="ml-1 text-[11.5px] text-accent">
                  · {orderedCount}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <span className="text-xs text-ink-soft">
          这餐已点 {orderedCount} 道 · 昨天 {yesterdayCount} · 明天 {tomorrowCount}
        </span>
      </div>

      {locked ? (
        <p className="mt-3 rounded-lg border border-border bg-muted px-3 py-2 text-[13px] text-ink-soft">
          这一餐已经结束，历史菜单锁定了，不能再加菜
        </p>
      ) : null}
      <PendingShareRequests date={date} />
    </>
  );
}

export function OrderDishCard({
  dish,
  inCart,
  orderedByNames,
  orderedByMe,
  locked,
  onToggle,
}: {
  dish: Dish;
  inCart: boolean;
  orderedByNames: string | null;
  orderedByMe: boolean;
  locked: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={
        'group surface-card relative overflow-hidden rounded-[22px] border bg-surface transition-[border-color,box-shadow,transform] duration-150 ' +
        (inCart
          ? 'border-accent/65 ring-1 ring-accent/25'
          : orderedByNames
            ? 'border-accent/35'
            : 'border-border/55 hover:border-border')
      }
    >
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-muted/75">
        <DishVisual photoUrl={dish.photoUrl} category={dish.category} alt={dish.name} hoverZoom />
        {orderedByNames ? (
          <span className="absolute left-2.5 top-2.5 max-w-[calc(100%-1.25rem)] truncate rounded-full bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-accent shadow-xs backdrop-blur-md">
            已点 · {orderedByNames}
          </span>
        ) : null}
      </div>
      <div className="px-3 py-2.5 pr-12">
        <p className="truncate text-[14.5px] font-semibold text-ink">{dish.name}</p>
        <p className="mt-0.5 text-[12px] text-ink-soft">
          {dish.estMinutes ? `${dish.estMinutes} 分钟` : '时间灵活'} · 难度 {dish.difficulty}
        </p>
      </div>
      <button
        type="button"
        aria-label={inCart ? `从菜单移除${dish.name}` : `把${dish.name}加进菜单`}
        aria-pressed={inCart || orderedByMe}
        disabled={locked || orderedByMe}
        onClick={() => {
          navigator.vibrate?.(8);
          onToggle();
        }}
        className={
          'absolute bottom-2.5 right-2.5 grid size-9 place-items-center rounded-full text-base font-semibold ' +
          'transition-[background-color,color,transform,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-90 ' +
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-45 ' +
          (inCart || orderedByMe
            ? 'bg-accent-soft text-accent'
            : 'bg-cta text-on-cta shadow-[0_4px_12px_-4px_oklch(0.18_0.02_240/0.38)] hover:opacity-92')
        }
      >
        {inCart || orderedByMe ? '✓' : '＋'}
      </button>
    </div>
  );
}

export function OrderSubmittedBanner({
  date,
  dateLabel,
  mealType,
  dishNames,
  onOpenPoster,
  onDismiss,
}: {
  date: string;
  dateLabel: string;
  mealType: MealType;
  dishNames: string[];
  onOpenPoster: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="status"
      data-order-submitted-banner
      className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-card border border-accent/35 bg-accent-soft/55 px-3.5 py-2.5 text-[13px] text-ink"
    >
      <p className="min-w-0 flex-1 font-medium">
        <span className="text-accent">✓</span> 已提交到{dateLabel}
        {MEAL_LABELS[mealType]}：{dishNames.join('、')}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={`/eat/kitchen?date=${date}&meal=${mealType}`}
          className="rounded-full bg-accent px-3 py-1 text-[12px] font-semibold text-on-accent transition-opacity hover:opacity-90"
        >
          去厨房看这一餐 →
        </Link>
        <button
          type="button"
          onClick={onOpenPoster}
          className="rounded-full border border-accent/35 bg-surface px-2.5 py-1 text-[12px] font-medium text-accent hover:bg-muted"
        >
          导菜单图
        </button>
        <button
          type="button"
          aria-label="关闭提交提示"
          onClick={onDismiss}
          className="grid size-7 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
