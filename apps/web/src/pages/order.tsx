import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { DishCategory, MealType, MenuItem, RecipeDish } from '@family/contracts';
import { DISH_CATEGORIES } from '@family/contracts';
import { isDateOnly } from '@family/shared';
import { isMeal } from '../lib/meal-deep-link';
import { CATEGORY_EMOJI, useCart } from '../lib/cart';
import { useAuth } from '../lib/auth';
import { avatarText } from '../lib/visuals';
import {
  MEAL_LABELS,
  shiftDays,
  useAddMenuItems,
  useCreateDish,
  useDishes,
  useMenu,
  useMenuDateCounts,
  useRecipes,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { useHouseholdToday } from '../lib/use-household-today';
import { MenuPosterDialog } from '../components/menu-poster-dialog';
import { MenuShareDialog } from '../components/menu-share-dialog';
import { OrderCartPanel } from '../components/order-cart-panel';
import { OrderDishCard, OrderSubmittedBanner, OrderToolbar, upcomingSaturday } from '../components/order-dish-card';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, Input, Page, buttonClass, selectClass } from '../components/ui';

export function OrderPage() {
  const { session } = useAuth();
  const cart = useCart();
  const [params, setParams] = useSearchParams();
  const setTarget = cart.setTarget;
  const queryDish = params.get('q')?.trim() || null;
  const [keyword, setKeyword] = useState(() => queryDish ?? '');
  const [consumedDish, setConsumedDish] = useState<string | null>(queryDish);
  if (queryDish && consumedDish !== queryDish) {
    setConsumedDish(queryDish);
    setKeyword(queryDish);
  }
  useEffect(() => {
    const date = params.get('date');
    const mealParam = params.get('meal') ?? params.get('mealType');
    const q = params.get('q');
    if (!date && !mealParam && !q) return;
    const meal = isMeal(mealParam) ? mealParam : null;
    if (date && isDateOnly(date)) setTarget(date, meal ?? 'dinner');
    else if (!date && meal) setTarget(cart.date, meal);
    const next = new URLSearchParams(params);
    next.delete('date');
    next.delete('meal');
    next.delete('mealType');
    next.delete('q');
    setParams(next, { replace: true });
  }, [params, setParams, setTarget, cart.date]);

  const today = useHouseholdToday();
  const tomorrow = shiftDays(today, 1);
  const weekend = upcomingSaturday(today);

  const [category, setCategory] = useState<DishCategory | null>(null);
  const [quickOnly, setQuickOnly] = useState(false);
  const [cookMemberId, setCookMemberId] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<{
    date: string;
    mealType: MealType;
    dishNames: string[];
  } | null>(null);

  const dishes = useDishes();
  const recipes = useRecipes();
  const menu = useMenu(cart.date, cart.mealType);
  const counts = useMenuDateCounts(shiftDays(cart.date, -1), shiftDays(cart.date, 2));
  const addItems = useAddMenuItems(cart.date, cart.mealType);
  const createDish = useCreateDish();

  const locked = menu.data?.status === 'done';
  const alreadyOrdered = useMemo(
    () => (menu.data?.items ?? []).filter((item) => item.status !== 'rejected'),
    [menu.data?.items],
  );

  const orderedByDish = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of alreadyOrdered) {
      map.set(item.dishId, [...(map.get(item.dishId) ?? []), item]);
    }
    return map;
  }, [alreadyOrdered]);

  const recipesByDish = useMemo(() => {
    const map = new Map<string, RecipeDish>();
    for (const item of recipes.data ?? []) map.set(item.id, item);
    return map;
  }, [recipes.data]);

  const skilledMembers = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of recipes.data ?? []) {
      for (const skill of item.skills) {
        map.set(skill.memberId, `${avatarText(skill.member.avatarEmoji)} ${skill.member.name}`);
      }
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [recipes.data]);

  const word = keyword.trim();
  const visible = useMemo(
    () =>
      (dishes.data ?? []).filter((dish) => {
        if (category && dish.category !== category) return false;
        if (word && !dish.name.includes(word)) return false;
        if (quickOnly && (dish.estMinutes == null || dish.estMinutes > 20)) return false;
        if (cookMemberId) {
          const r = recipesByDish.get(dish.id);
          if (!r?.skills.some((s) => s.memberId === cookMemberId)) return false;
        }
        return true;
      }),
    [dishes.data, word, category, quickOnly, cookMemberId, recipesByDish],
  );

  function submit() {
    if (!menu.data || cart.entries.length === 0) return;
    const dishNames = cart.entries.map((entry) => entry.dish.name);
    const submitDate = cart.date;
    const submitMeal = cart.mealType;
    addItems.mutate(
      {
        menuId: menu.data.id,
        items: cart.entries.map((entry) => ({
          dishId: entry.dish.id,
          recipeVariantId: entry.recipeVariantId || undefined,
          note: entry.note.trim() || undefined,
        })),
      },
      {
        onSuccess: () => {
          const count = dishNames.length;
          navigator.vibrate?.(12);
          cart.clear();
          setCartOpen(false);
          setLastSubmitted({ date: submitDate, mealType: submitMeal, dishNames });
          pushToast(`${count} 道菜已加进${MEAL_LABELS[submitMeal]}`, undefined, 'success');
        },
      },
    );
  }

  async function createAndAdd() {
    if (!word) return;
    const dish = await createDish.mutateAsync({ name: word, category: category ?? '荤菜' });
    cart.add(dish);
    setKeyword('');
  }

  const dayCount = (value: string) => counts.data?.find((row) => row.date === value)?.count ?? 0;
  const dateDisplay =
    cart.date === today ? '今天' : cart.date === tomorrow ? '明天' : cart.date.slice(5);
  const activeSubmitted =
    lastSubmitted && lastSubmitted.date === cart.date && lastSubmitted.mealType === cart.mealType
      ? lastSubmitted
      : null;

  const cartPanelNode = (
    <OrderCartPanel
      dateLabel={dateDisplay}
      mealType={cart.mealType}
      alreadyOrdered={alreadyOrdered}
      entries={cart.entries}
      recipesByDish={recipesByDish}
      locked={locked}
      submitting={addItems.isPending}
      menuReady={Boolean(menu.data)}
      onSetNote={cart.setNote}
      onSetVariant={cart.setVariant}
      onRemove={cart.remove}
      onClear={cart.clear}
      onSubmit={submit}
      onOpenPoster={() => setPosterOpen(true)}
      onOpenShare={() => setShareOpen(true)}
    />
  );

  return (
    <Page
      title="点菜"
      subtitle={`${session?.member.name ?? ''}，这顿想吃点什么？共 ${dishes.data?.length ?? 0} 道家常菜`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-9 px-3 text-[13px]"
            onClick={() => setShareOpen(true)}
          >
            分享点菜
          </Button>
          <Button
            variant="outline"
            className="h-9 px-3 text-[13px]"
            onClick={() => setPosterOpen(true)}
          >
            导出菜单图
          </Button>
          <Link
            to={`/eat/kitchen?date=${cart.date}&meal=${cart.mealType}`}
            className="inline-flex h-9 items-center rounded-full border border-border/75 bg-surface px-3.5 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-muted/65"
          >
            去厨房看这一餐 →
          </Link>
        </div>
      }
      toolbar={
        <OrderToolbar
          date={cart.date}
          mealType={cart.mealType}
          today={today}
          tomorrow={tomorrow}
          weekend={weekend}
          orderedCount={alreadyOrdered.length}
          yesterdayCount={dayCount(shiftDays(cart.date, -1))}
          tomorrowCount={dayCount(shiftDays(cart.date, 1))}
          locked={locked}
          onSetTarget={cart.setTarget}
        />
      }
    >
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <div className="min-w-0">
          {activeSubmitted ? (
            <OrderSubmittedBanner
              date={cart.date}
              dateLabel={dateDisplay}
              mealType={activeSubmitted.mealType}
              dishNames={activeSubmitted.dishNames}
              onOpenPoster={() => setPosterOpen(true)}
              onDismiss={() => setLastSubmitted(null)}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[180px] flex-1">
              <Input
                value={keyword}
                placeholder="搜菜名"
                className="rounded-full"
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <button
              type="button"
              aria-pressed={quickOnly}
              onClick={() => setQuickOnly((v) => !v)}
              className={
                'h-10 rounded-full border px-3.5 text-[13px] font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[.97] ' +
                (quickOnly
                  ? 'border-transparent bg-cta text-on-cta'
                  : 'border-border/65 bg-surface text-ink-soft hover:bg-muted/70 hover:text-ink')
              }
            >
              ⏱ 快手菜(≤20分)
            </button>
            {skilledMembers.length > 0 ? (
              <select
                aria-label="按拿手成员筛选"
                value={cookMemberId}
                onChange={(e) => setCookMemberId(e.target.value)}
                className={`${selectClass} h-10 rounded-full px-3.5`}
              >
                <option value="">不限掌勺人</option>
                {skilledMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}拿手
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            {[null, ...DISH_CATEGORIES].map((value) => (
              <button
                key={value ?? 'all'}
                type="button"
                aria-pressed={category === value}
                onClick={() => setCategory(value)}
                className={
                  'shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[.97] ' +
                  (category === value
                    ? 'border-transparent bg-cta text-on-cta'
                    : 'border-border/60 bg-surface text-ink-soft hover:bg-muted/70 hover:text-ink')
                }
              >
                {value ? `${CATEGORY_EMOJI[value] ?? ''} ${value}` : '全部'}
              </button>
            ))}
          </div>

          <QueryFrame query={dishes} skeleton={<ListSkeleton rows={4} />}>
            {visible.length === 0 ? (
              <div className="col-span-full flex flex-col items-start gap-2 py-6">
                <p className="text-sm text-ink-soft">
                  {word
                    ? `家里还没有「${word}」`
                    : quickOnly || cookMemberId
                      ? '没有符合当前筛选条件的菜品'
                      : category
                        ? `家里还没有「${category}」`
                        : '家里还没有菜品'}
                </p>
                {!word && !category && !quickOnly && !cookMemberId ? (
                  <Link to="/eat/recipes?create=1" className={buttonClass('primary', 'h-9 px-3 text-[13px]')}>
                    去加一道
                  </Link>
                ) : null}
                {(quickOnly || cookMemberId) ? (
                  <Button
                    variant="outline"
                    className="h-9 px-3 text-[13px]"
                    onClick={() => {
                      setQuickOnly(false);
                      setCookMemberId('');
                    }}
                  >
                    清除筛选条件
                  </Button>
                ) : null}
                {word && !locked ? (
                  <Button
                    className="h-9 px-3 text-[13px]"
                    disabled={createDish.isPending}
                    onClick={createAndAdd}
                  >
                    {createDish.isPending ? '新建中…' : `新建「${word}」并加进菜单`}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div data-order-dishes className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {visible.map((dish) => {
                  const existing = orderedByDish.get(dish.id) ?? [];
                  const orderedNames =
                    existing.length > 0
                      ? [...new Set(existing.map((i) => i.requestedBy.name))].join('、')
                      : null;
                  const orderedByMe = existing.some((i) => i.requestedById === session?.member.id);
                  return (
                    <OrderDishCard
                      key={dish.id}
                      dish={dish}
                      locked={locked}
                      inCart={cart.has(dish.id)}
                      orderedByNames={orderedNames}
                      orderedByMe={orderedByMe}
                      onToggle={() => (cart.has(dish.id) ? cart.remove(dish.id) : cart.add(dish))}
                    />
                  );
                })}
              </div>
            )}
          </QueryFrame>
        </div>
      </div>

      <aside className="hidden lg:block lg:w-[330px] lg:flex-none">{cartPanelNode}</aside>

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-20 px-4 lg:hidden">
        {cartOpen ? <div className="pointer-events-auto pb-2.5">{cartPanelNode}</div> : null}
        <div className="pointer-events-auto mx-auto max-w-[440px]">
          <Button
            variant={cart.entries.length > 0 ? 'primary' : 'outline'}
            className={
              'h-12 w-full rounded-full shadow-[0_12px_28px_-10px_oklch(0.18_0.02_240/0.35)] ' +
              (!cartOpen && cart.entries.length === 0 && alreadyOrdered.length > 0
                ? 'border-accent/45 bg-accent-soft font-semibold text-accent hover:bg-accent-soft/80'
                : '')
            }
            onClick={() => setCartOpen((open) => !open)}
          >
            {cartOpen
              ? '收起菜单'
              : cart.entries.length > 0
                ? `你的菜单 · ${cart.entries.length} 道`
                : alreadyOrdered.length > 0
                  ? `✓ 本餐已点 ${alreadyOrdered.length} 道 · 查看或加菜`
                  : '你的菜单 · 0 道'}
          </Button>
        </div>
      </div>

      {posterOpen ? (
        <MenuPosterDialog
          date={cart.date}
          defaultMealType={cart.mealType}
          initialScope="single"
          currentMenu={menu.data ?? null}
          onClose={() => setPosterOpen(false)}
        />
      ) : null}
      {shareOpen ? (
        <MenuShareDialog
          date={cart.date}
          defaultMealType={cart.mealType}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </Page>
  );
}
