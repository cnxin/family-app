import type { Menu, MenuItem } from '@family/contracts';
import { MEAL_LABELS } from '../lib/queries';
import { EMPTY_SCENE_ART } from '../lib/visuals';
import { QueryFailure, StaleNotice } from './query-state';
import { Skeleton } from './skeleton';
import { SoftLink } from './soft-link';
import { DishVisual, MemberAvatar } from './visuals';

const ORDER: Menu['mealType'][] = ['breakfast', 'lunch', 'dinner'];

function liveItems(menu: Menu): MenuItem[] {
  return menu.items.filter((item) => item.status !== 'rejected');
}

function mealHref(menu: Menu, date: string, count: number) {
  const query = `date=${encodeURIComponent(date)}&meal=${menu.mealType}`;
  return count ? `/eat/kitchen?${query}` : `/eat/order?${query}`;
}

function mealStatus(live: MenuItem[]) {
  if (!live.length) return '还没点';
  const done = live.filter((item) => item.status === 'done').length;
  if (done === live.length) return '已上桌';
  return done ? `已好 ${done}/${live.length}` : `${live.length} 道`;
}

/** 选出主角餐：优先展示有菜的最近一顿（晚 → 午 → 早），都没点时默认展示晚餐位。 */
function pickFeatured(byMeal: Menu[]): Menu {
  for (const key of ['dinner', 'lunch', 'breakfast'] as const) {
    const found = byMeal.find((menu) => menu.mealType === key);
    if (found && liveItems(found).length > 0) return found;
  }
  return byMeal[2]!;
}

function FeaturedMealPoster({ menu, date }: { menu: Menu; date: string }) {
  const live = liveItems(menu);
  const label = MEAL_LABELS[menu.mealType];
  const names = live.map((item) => item.dish.name).join(' · ');
  const status = mealStatus(live);
  const href = mealHref(menu, date, live.length);

  return (
    <SoftLink
      to={href}
      className="group surface-card flex min-w-0 flex-col overflow-hidden rounded-card border border-border/55 bg-surface transition-[transform,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[.99]"
    >
      <div className="relative h-[154px] w-full overflow-hidden bg-muted/70 sm:h-[172px]">
        {live.length >= 2 ? (
          <div className="grid h-full w-full grid-cols-[1.38fr_1fr] grid-rows-[100%] gap-0.5 overflow-hidden">
            <div className="grid min-h-0 place-items-center overflow-hidden bg-muted/60">
              <DishVisual photoUrl={live[0]!.dish.photoUrl} category={live[0]!.dish.category} alt={live[0]!.dish.name} hoverZoom />
            </div>
            {live.length >= 3 ? (
              <div className="grid h-full min-h-0 grid-rows-[repeat(2,minmax(0,1fr))] gap-0.5 overflow-hidden">
                <div className="grid min-h-0 place-items-center overflow-hidden bg-muted/60">
                  <DishVisual photoUrl={live[1]!.dish.photoUrl} category={live[1]!.dish.category} alt={live[1]!.dish.name} hoverZoom />
                </div>
                <div className="grid min-h-0 place-items-center overflow-hidden bg-muted/60">
                  <DishVisual photoUrl={live[2]!.dish.photoUrl} category={live[2]!.dish.category} alt={live[2]!.dish.name} hoverZoom />
                </div>
              </div>
            ) : (
              <div className="grid min-h-0 place-items-center overflow-hidden bg-muted/60">
                <DishVisual photoUrl={live[1]!.dish.photoUrl} category={live[1]!.dish.category} alt={live[1]!.dish.name} hoverZoom />
              </div>
            )}
          </div>
        ) : live.length === 1 ? (
          <div className="grid h-full w-full place-items-center overflow-hidden bg-muted/60">
            <DishVisual photoUrl={live[0]!.dish.photoUrl} category={live[0]!.dish.category} alt={live[0]!.dish.name} hoverZoom />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center gap-3.5 bg-muted/35 px-6">
            <span aria-hidden="true" className="empty-spot size-20 shrink-0">
              <img src={EMPTY_SCENE_ART.kitchen} alt="" loading="lazy" className="empty-spot-img" />
            </span>
            <div className="min-w-0">
              <p className="text-[14.5px] font-semibold text-ink">{label}还没安排</p>
              <p className="mt-0.5 text-[12.5px] text-ink-soft">挑几道家常菜，或点小管家推荐</p>
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="rounded-full bg-surface/88 px-2.5 py-1 text-[11.5px] font-semibold text-ink shadow-xs backdrop-blur-md">
            {label} · {status}
          </span>
          {menu.chef ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface/88 py-0.5 pl-1 pr-2.5 text-[11.5px] font-medium text-ink shadow-xs backdrop-blur-md">
              <MemberAvatar avatar={menu.chef.avatarEmoji} size="xs" />
              <span className="truncate">{menu.chef.name}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-bold tracking-[-0.02em] text-ink">
            {live.length ? `${label} ${live.length} 道菜` : `去点${label}`}
          </p>
          <p className="mt-0.5 truncate text-[12.5px] text-ink-soft">
            {live.length ? names : '点右侧进入家庭点菜'}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-cta text-on-cta transition-transform duration-150 group-hover:translate-x-0.5"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </span>
      </div>
    </SoftLink>
  );
}

function CompactMealCard({ menu, date }: { menu: Menu; date: string }) {
  const live = liveItems(menu);
  const label = MEAL_LABELS[menu.mealType];
  const href = mealHref(menu, date, live.length);
  return (
    <SoftLink
      to={href}
      className="group surface-card flex min-h-[70px] min-w-0 flex-1 items-center gap-3 rounded-[20px] border border-border/55 bg-surface px-3.5 py-2.5 transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface active:scale-[.98]"
    >
      {live.length ? (
        <span className="size-10 shrink-0 overflow-hidden rounded-xl bg-muted/75">
          <DishVisual photoUrl={live[0]!.dish.photoUrl} category={live[0]!.dish.category} alt={live[0]!.dish.name} />
        </span>
      ) : (
        <span aria-hidden="true" className="empty-spot size-10 shrink-0">
          <img src={EMPTY_SCENE_ART.kitchen} alt="" loading="lazy" className="empty-spot-img" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-semibold text-ink">{label}</p>
        <p className="mt-0.5 truncate text-[12px] text-ink-soft">
          {live.length ? `${mealStatus(live)}${menu.chef ? ` · ${menu.chef.name}` : ''}` : '还没点 · 去点'}
        </p>
      </div>
      <span aria-hidden="true" className="shrink-0 text-[15px] text-ink-soft/75 transition-transform duration-150 group-hover:translate-x-0.5">
        {live.length ? '›' : '+'}
      </span>
    </SoftLink>
  );
}

/** 方案 B 聚焦当餐画报卡 + 另外两餐紧凑直达卡（每顿饭保持单一可见链接）。 */
export function TodayMeals({
  menus,
  date,
  pending,
  failed = false,
  stale = false,
  onRetry,
}: {
  menus: Menu[];
  date: string;
  pending: boolean;
  failed?: boolean;
  stale?: boolean;
  onRetry?: () => void;
}) {
  if (pending) {
    return (
      <div className="grid gap-3 md:grid-cols-[1.55fr_1fr]">
        <div className="surface-card overflow-hidden rounded-card border border-border/55 bg-surface">
          <Skeleton className="h-[154px] w-full rounded-none sm:h-[172px]" />
          <div className="p-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-2 h-3 w-3/4" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-col md:gap-3">
          <Skeleton className="h-[70px] w-full rounded-[20px] md:flex-1" />
          <Skeleton className="h-[70px] w-full rounded-[20px] md:flex-1" />
        </div>
      </div>
    );
  }
  if (failed) return <QueryFailure onRetry={() => onRetry?.()} />;

  const byMeal = ORDER.map(
    (meal) =>
      menus.find((menu) => menu.mealType === meal) ?? {
        id: `empty-${meal}`,
        mealType: meal,
        items: [],
        chef: null,
      },
  ) as Menu[];

  const featured = pickFeatured(byMeal);
  const others = byMeal.filter((menu) => menu.mealType !== featured.mealType);

  return (
    <div>
      {stale ? <StaleNotice onRetry={onRetry} /> : null}
      <div className="grid gap-3 md:grid-cols-[1.55fr_1fr]">
        <FeaturedMealPoster menu={featured} date={date} />
        <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-col md:gap-3">
          {others.map((menu) => (
            <CompactMealCard key={menu.mealType} menu={menu} date={date} />
          ))}
        </div>
      </div>
    </div>
  );
}
