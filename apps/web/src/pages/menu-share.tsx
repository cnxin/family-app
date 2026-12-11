import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { DishCategory, MealType, PublicShareDish } from '@family/contracts';
import { DISH_CATEGORIES } from '@family/contracts';
import { NavIcon } from '../components/nav-icon';
import { Button, Card, Input } from '../components/ui';
import { CATEGORY_EMOJI } from '../lib/cart';
import { DishVisual } from '../components/visuals';
import {
  QUICK_FLAVOR_TAGS,
  formatPosterDate,
  hasFlavorTag,
  toggleFlavorTag,
} from '../lib/menu-poster-data';
import {
  MEAL_LABELS,
  getMenuShareClientToken,
  readSavedShareGuestName,
  usePublicMenuShare,
  useSubmitPublicMenuShare,
  useWithdrawPublicMenuShare,
  writeSavedShareGuestName,
} from '../lib/queries';
import { applyTheme, readTheme } from '../lib/theme';

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-x-hidden pb-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,var(--color-accent-soft)_0%,transparent_72%)] opacity-80"
      />
      <div className="relative mx-auto w-full max-w-[680px] px-4 pt-8 sm:px-6">{children}</div>
    </div>
  );
}

const REQUEST_STATUS_TEXT = {
  pending: { label: '等家里人确认', cls: 'text-warm bg-warm-soft/80' },
  accepted: { label: '已加进菜单', cls: 'text-accent bg-accent-soft' },
  rejected: { label: '这次未安排', cls: 'text-ink-soft bg-muted' },
} as const;

export function MenuSharePage() {
  const token = useParams<{ token: string }>().token ?? '';
  const [clientToken] = useState(getMenuShareClientToken);
  const share = usePublicMenuShare(token, clientToken);
  const submit = useSubmitPublicMenuShare(token, clientToken);
  const withdraw = useWithdrawPublicMenuShare(token, clientToken);

  const [guestName, setGuestName] = useState(readSavedShareGuestName);
  const [selectedMeal, setSelectedMeal] = useState<MealType | null>(null);
  const [category, setCategory] = useState<DishCategory | null>(null);
  const [keyword, setKeyword] = useState('');
  const [basket, setBasket] = useState<Map<string, { dish: PublicShareDish; note: string }>>(
    () => new Map(),
  );
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  useEffect(() => applyTheme(readTheme()), []);

  const data = share.data;
  const activeMeal: MealType =
    selectedMeal && data?.allowedMeals.includes(selectedMeal)
      ? selectedMeal
      : (data?.allowedMeals[0] ?? 'dinner');

  const mealInfo = data?.existingMeals.find((m) => m.mealType === activeMeal);
  const mealLocked = Boolean(mealInfo?.locked);

  const visibleDishes = useMemo(() => {
    const word = keyword.trim();
    return (data?.dishes ?? []).filter(
      (d) => (!category || d.category === category) && (!word || d.name.includes(word)),
    );
  }, [data?.dishes, category, keyword]);

  if (share.isLoading) {
    return (
      <Frame>
        <p className="mt-24 text-center text-sm text-ink-soft">正在打开菜单…</p>
      </Frame>
    );
  }

  if (!data) {
    return (
      <Frame>
        <Card className="mt-16 p-8 text-center">
          <h1 className="text-xl font-semibold">这个点菜链接已经失效了</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            链接可能已过期或被家里人关闭。可以让家人重新发一条链接，或直接发菜单图片给你。
          </p>
          <Button variant="outline" className="mt-5 rounded-full px-5" onClick={() => void share.refetch()}>
            重试打开
          </Button>
        </Card>
      </Frame>
    );
  }

  function toggleDish(dish: PublicShareDish) {
    if (mealLocked) return;
    navigator.vibrate?.(8);
    setBasket((prev) => {
      const next = new Map(prev);
      if (next.has(dish.id)) next.delete(dish.id);
      else next.set(dish.id, { dish, note: '' });
      return next;
    });
  }

  function updateDishNote(dishId: string, note: string) {
    setBasket((prev) => {
      const found = prev.get(dishId);
      if (!found) return prev;
      const next = new Map(prev);
      next.set(dishId, { ...found, note });
      return next;
    });
  }

  const hostName = data.hostName;

  function handleSubmit() {
    const cleanName = guestName.trim();
    if (!cleanName || basket.size === 0 || mealLocked) return;
    writeSavedShareGuestName(cleanName);
    setSubmitNotice(null);
    submit.mutate(
      {
        guestName: cleanName,
        mealType: activeMeal,
        items: [...basket.values()].map((entry) => ({
          dishId: entry.dish.id,
          note: entry.note.trim() || undefined,
        })),
      },
      {
        onSuccess: (created) => {
          setBasket(new Map());
          navigator.vibrate?.(12);
          setSubmitNotice(`已把 ${created.length} 道菜发给${hostName}确认！`);
        },
        onError: (err) => {
          setSubmitNotice(err instanceof Error ? err.message : '提交未成功，请稍后再试');
        },
      },
    );
  }

  const basketEntries = [...basket.values()];

  return (
    <Frame>
      <header className="text-center">
        <span className="mx-auto flex size-13 items-center justify-center rounded-2xl tint-pine shadow-sm ring-1 ring-border/50">
          <NavIcon name="brand" size={24} />
        </span>
        <p className="mt-3 text-xs font-semibold tracking-wide text-accent">
          {data.householdName} · 家常点菜
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-[-0.025em]">
          {formatPosterDate(data.menuDate)}
          {data.mealType ? ` · ${MEAL_LABELS[data.mealType]}` : ''}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          {data.title ?? `${data.hostName}邀你挑几道想吃的家常菜，提交后由家里人确认安排`}
        </p>
      </header>

      {data.allowedMeals.length > 1 ? (
        <div className="mt-5 flex justify-center gap-1.5" role="group" aria-label="选择餐次">
          {data.allowedMeals.map((meal) => (
            <button
              key={meal}
              type="button"
              aria-pressed={activeMeal === meal}
              onClick={() => setSelectedMeal(meal)}
              className={
                'h-9 rounded-full border px-4 text-[13.5px] transition-colors ' +
                (activeMeal === meal
                  ? 'border-accent bg-accent text-on-accent font-semibold'
                  : 'border-border bg-surface text-ink-soft hover:text-ink')
              }
            >
              {MEAL_LABELS[meal]}
            </button>
          ))}
        </div>
      ) : null}

      {mealInfo && mealInfo.dishNames.length > 0 ? (
        <Card className="mt-4 px-4 py-3">
          <p className="text-[12.5px] text-ink-soft">
            这餐家里已点：
            <span className="font-medium text-ink">{mealInfo.dishNames.join('、')}</span>
          </p>
        </Card>
      ) : null}

      {submitNotice ? (
        <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft/60 px-4 py-3 text-sm font-medium text-accent">
          {submitNotice}
        </div>
      ) : null}

      {data.myRequests.length > 0 ? (
        <Card className="mt-4 p-4">
          <h2 className="text-[14px] font-semibold">我已提交的点菜（{data.myRequests.length}）</h2>
          <ul className="mt-2.5 flex flex-col gap-2">
            {data.myRequests.map((req) => {
              const badge = REQUEST_STATUS_TEXT[req.status];
              return (
                <li
                  key={req.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-muted/55 px-3 py-2 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-ink">
                      {MEAL_LABELS[req.mealType]} · {req.dishName}
                    </span>
                    {req.note ? <span className="ml-1.5 text-warm">（{req.note}）</span> : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {req.status === 'pending' ? (
                      <button
                        type="button"
                        disabled={withdraw.isPending}
                        onClick={() => withdraw.mutate(req.id)}
                        className="text-[12px] text-ink-soft hover:text-danger"
                      >
                        撤回
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card className="mt-4 p-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">你的称呼</span>
          <Input
            value={guestName}
            maxLength={40}
            placeholder="比如：小姨、老张、爸妈"
            onChange={(e) => setGuestName(e.target.value)}
          />
        </label>

        <div className="mt-4">
          <Input
            value={keyword}
            placeholder="搜想吃的菜名"
            onChange={(e) => setKeyword(e.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[null, ...DISH_CATEGORIES].map((cat) => (
              <button
                key={cat ?? 'all'}
                type="button"
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
                className={
                  'rounded-full border px-3 py-1 text-[12.5px] transition-colors ' +
                  (category === cat
                    ? 'border-accent bg-accent-soft font-medium text-accent'
                    : 'border-border text-ink-soft hover:bg-muted')
                }
              >
                {cat ? `${CATEGORY_EMOJI[cat] ?? ''} ${cat}` : '全部'}
              </button>
            ))}
          </div>
        </div>

        {mealLocked ? (
          <p className="mt-4 rounded-lg bg-muted px-3 py-3 text-center text-[13px] text-ink-soft">
            这一餐已经结束锁定了，不能再加菜
          </p>
        ) : (
          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {visibleDishes.map((dish) => {
              const picked = basket.has(dish.id);
              const alreadyInMenu = mealInfo?.dishNames.includes(dish.name) ?? false;
              return (
                <div
                  key={dish.id}
                  className={
                    'relative overflow-hidden rounded-xl border bg-surface transition-colors ' +
                    (picked ? 'border-accent ring-1 ring-accent/25' : 'border-border/80')
                  }
                >
                  <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-muted/70">
                    <DishVisual photoUrl={dish.photoUrl} category={dish.category} alt={dish.name} />
                    {alreadyInMenu ? (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-surface/90 px-2 py-0.5 text-[10.5px] font-semibold text-accent">
                        已在菜单
                      </span>
                    ) : null}
                  </div>
                  <div className="px-2.5 py-2 pr-10">
                    <p className="truncate text-[13.5px] font-semibold text-ink">{dish.name}</p>
                    <p className="text-[11.5px] text-ink-soft">
                      {dish.estMinutes ? `${dish.estMinutes} 分钟` : dish.category}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={picked ? `取消选择${dish.name}` : `选择${dish.name}`}
                    aria-pressed={picked}
                    onClick={() => toggleDish(dish)}
                    className={
                      'absolute bottom-2 right-2 grid size-8 place-items-center rounded-full border text-sm font-semibold ' +
                      (picked
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border bg-surface text-accent')
                    }
                  >
                    {picked ? '✓' : '＋'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {basketEntries.length > 0 ? (
        <Card className="mt-4 p-4">
          <h2 className="text-[14.5px] font-semibold">
            已选 {basketEntries.length} 道（可勾选口味叮嘱）
          </h2>
          <div className="mt-2.5 flex flex-col gap-3">
            {basketEntries.map(({ dish, note }) => (
              <div key={dish.id} className="rounded-xl border border-border/75 bg-muted/25 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{dish.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleDish(dish)}
                    className="text-xs text-ink-soft hover:text-danger"
                  >
                    移除
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {QUICK_FLAVOR_TAGS.map((tag) => {
                    const active = hasFlavorTag(note, tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateDishNote(dish.id, toggleFlavorTag(note, tag))}
                        className={
                          'rounded-full border px-2.5 py-0.5 text-[11.5px] transition-colors ' +
                          (active
                            ? 'border-warm/50 bg-warm-soft font-medium text-warm'
                            : 'border-border bg-surface text-ink-soft')
                        }
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <Input
                  value={note}
                  placeholder="补充口味或忌口（选填）"
                  onChange={(e) => updateDishNote(dish.id, e.target.value)}
                  className="mt-2 h-8 text-[12.5px]"
                />
              </div>
            ))}
          </div>
          <Button
            className="mt-4 h-11 w-full"
            disabled={!guestName.trim() || submit.isPending}
            onClick={handleSubmit}
          >
            {!guestName.trim()
              ? '请先在上方填写你的称呼'
              : submit.isPending
                ? '提交中…'
                : `提交给${data.hostName}确认（${basketEntries.length} 道）`}
          </Button>
        </Card>
      ) : null}
    </Frame>
  );
}
