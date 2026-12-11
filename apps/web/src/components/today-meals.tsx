import type { Menu, MenuItem } from '@family/contracts';
import { MEAL_LABELS } from '../lib/queries';
import { EMPTY_SCENE_ART } from '../lib/visuals';
import { QueryFailure, StaleNotice } from './query-state';
import { Skeleton } from './skeleton';
import { SoftLink } from './soft-link';
import { DishVisual, MemberAvatar } from './visuals';

const ORDER: Menu['mealType'][] = ['breakfast', 'lunch', 'dinner'];

const MEAL_DOT: Record<Menu['mealType'], string> = {
  breakfast: 'bg-warm/75',
  lunch: 'bg-accent/80',
  dinner: 'bg-ink-soft/65',
};

/** 一道菜的小方块：有照片用照片，没有就用暖纸水粉菜类插画兜底，别留空洞。 */
function DishTile({ item }: { item: MenuItem }) {
  return (
    <span
      title={item.dish.name}
      className={
        // 格子跟着卡片宽度缩，不能 shrink-0：四个 48px 的方块加间距是 210px，
        // 比卡片里能用的宽度还宽，实测撑出去 11px。max-w 是另一头的保险——
        // 只有一道菜的时候别把这一格拉成一条横幅
        'grid h-12 min-w-0 max-w-[56px] flex-1 place-items-center overflow-hidden rounded-[10px] ' +
        'bg-muted/75 text-[19px] ring-1 ring-inset ring-border/60 ' +
        (item.status === 'done' ? 'opacity-55' : '')
      }
    >
      <DishVisual photoUrl={item.dish.photoUrl} category={item.dish.category} />
    </span>
  );
}

function MealCard({ menu, date }: { menu: Menu; date: string }) {
  const live = menu.items.filter((item) => item.status !== 'rejected');
  const done = live.filter((item) => item.status === 'done').length;
  const names = live.map((item) => item.dish.name).join('、');

  const query = `date=${encodeURIComponent(date)}&meal=${menu.mealType}`;
  return (
    <SoftLink
      to={live.length ? `/eat/kitchen?${query}` : `/eat/order?${query}`}
      className="group surface-card flex min-w-0 flex-col overflow-hidden rounded-card border border-border/80 bg-surface p-3.5 transition-[border-color,background-color,transform] duration-150 hover:border-accent/40 hover:bg-surface active:scale-[.99]"
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${MEAL_DOT[menu.mealType]}`} />
        <span className="text-[13.5px] font-semibold text-ink">{MEAL_LABELS[menu.mealType]}</span>
        {live.length ? (
          <span
            className={
              'rounded-full px-2 py-0.5 text-[11px] font-medium ' +
              (done === live.length
                ? 'bg-accent-soft text-accent'
                : done
                  ? 'bg-warm-soft text-warm'
                  : 'bg-muted text-ink-soft')
            }
          >
            {done === live.length ? '已上桌' : done ? `${done}/${live.length}` : `${live.length} 道`}
          </span>
        ) : null}
        {menu.chef ? (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 truncate rounded-full bg-muted/70 py-0.5 pl-1 pr-2 text-[11.5px] text-ink-soft">
            <MemberAvatar avatar={menu.chef.avatarEmoji} size="xs" />
            <span className="truncate">{menu.chef.name}</span>
          </span>
        ) : null}
      </div>

      {live.length ? (
        <>
          <div className="mt-3 flex gap-1.5">
            {live.slice(0, 3).map((item) => (
              <DishTile key={item.id} item={item} />
            ))}
            {live.length > 3 ? (
              <span className="grid h-12 min-w-0 max-w-[56px] flex-1 place-items-center rounded-[10px] bg-muted/75 text-[12px] font-medium text-ink-soft ring-1 ring-inset ring-border/60">
                +{live.length - 3}
              </span>
            ) : null}
          </div>
          <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-soft">{names}</p>
        </>
      ) : (
        <div className="mt-3 flex flex-1 flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-border/80 bg-muted/25 px-3 py-3 text-center transition-colors duration-150 group-hover:border-accent/35 group-hover:bg-accent-soft/30">
          <span aria-hidden="true" className="empty-spot size-11 shrink-0">
            <img src={EMPTY_SCENE_ART.kitchen} alt="" loading="lazy" className="empty-spot-img" />
          </span>
          <p className="text-[12.5px] font-medium text-ink-soft transition-colors duration-150 group-hover:text-accent">
            还没点 · 去点一个 →
          </p>
        </div>
      )}
    </SoftLink>
  );
}

/** 三餐并排，一眼看见今天吃什么——首页的主角就是这一块。 */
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
      <div className="grid gap-3 sm:grid-cols-3">
        {ORDER.map((key) => (
          <div key={key} className="surface-card rounded-card border border-border/80 bg-surface p-3.5">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="mt-3 h-12 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        ))}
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

  return (
    <div>
      {stale ? <StaleNotice onRetry={onRetry} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        {byMeal.map((menu) => (
          <MealCard key={menu.mealType} menu={menu} date={date} />
        ))}
      </div>
    </div>
  );
}
