import type { DishRecipeVariant, MealType, MenuItem, RecipeDish } from '@family/contracts';
import type { CartEntry } from '../lib/cart';
import { EMPTY_SCENE_ART } from '../lib/visuals';
import {
  QUICK_FLAVOR_TAGS,
  hasFlavorTag,
  summarizeCategories,
  toggleFlavorTag,
} from '../lib/menu-poster-data';
import { MEAL_LABELS } from '../lib/queries';
import { Button, Card, Input, selectClass } from './ui';
import { DishVisual } from './visuals';

export function OrderCartPanel({
  dateLabel,
  mealType,
  alreadyOrdered,
  entries,
  recipesByDish,
  locked,
  submitting,
  menuReady,
  onSetNote,
  onSetVariant,
  onRemove,
  onClear,
  onSubmit,
  onOpenPoster,
  onOpenShare,
}: {
  dateLabel: string;
  mealType: MealType;
  alreadyOrdered: MenuItem[];
  entries: CartEntry[];
  recipesByDish: Map<string, RecipeDish>;
  locked: boolean;
  submitting: boolean;
  menuReady: boolean;
  onSetNote: (dishId: string, note: string) => void;
  onSetVariant: (dishId: string, variantId: string | undefined) => void;
  onRemove: (dishId: string) => void;
  onClear: () => void;
  onSubmit: () => void;
  onOpenPoster: () => void;
  onOpenShare?: () => void;
}) {
  const combinedCategories = [
    ...alreadyOrdered.map((item) => item.dish.category),
    ...entries.map((entry) => entry.dish.category),
  ];
  const mixSummary = summarizeCategories(combinedCategories);

  return (
    <Card className="flex max-h-[72vh] flex-col overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)]">
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">你的菜单</p>
          <p className="mt-0.5 text-[12px] text-ink-soft">
            {dateLabel} · {MEAL_LABELS[mealType]}
            {mixSummary ? ` · ${mixSummary}` : ''}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent">
          {entries.length > 0 ? `待交 ${entries.length} 道` : `已点 ${alreadyOrdered.length} 道`}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
        {alreadyOrdered.length > 0 ? (
          <div className="border-b border-border/80 bg-muted/25 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-ink-soft">
                本餐已点（{alreadyOrdered.length} 道）
              </p>
              <button
                type="button"
                onClick={onOpenPoster}
                className="text-[12px] font-medium text-accent transition-colors hover:underline"
              >
                导出菜单图 →
              </button>
            </div>
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {alreadyOrdered.map((item) => (
                <li
                  key={item.id}
                  className="flex items-baseline justify-between gap-2 rounded-lg bg-surface/90 px-2.5 py-1.5 text-[13px] ring-1 ring-inset ring-border/60"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-ink">{item.dish.name}</span>
                    {item.note ? (
                      <span className="ml-1.5 rounded bg-warm-soft/80 px-1.5 py-0.5 text-[11px] text-warm">
                        {item.note}
                      </span>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[11.5px] text-ink-soft">
                    {item.requestedBy.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-7 text-center">
            <span aria-hidden="true" className="empty-spot size-20 shrink-0">
              <img
                src={alreadyOrdered.length > 0 ? EMPTY_SCENE_ART.kitchen : EMPTY_SCENE_ART.basket}
                alt=""
                loading="lazy"
                className="empty-spot-img"
              />
            </span>
            <p className="text-sm font-medium">
              {alreadyOrdered.length > 0 ? '要再加几道菜吗？' : '菜单还是空的'}
            </p>
            <p className="text-[12.5px] text-ink-soft">
              {alreadyOrdered.length > 0
                ? '本餐菜品已就绪，可直接导出大字菜单图发给父母买菜或掌勺'
                : '从菜品列表里挑今天想吃的，支持一键勾选少盐、免辣等长辈口味'}
            </p>
            {alreadyOrdered.length > 0 ? (
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Button variant="outline" className="h-9 px-3 text-[13px]" onClick={onOpenPoster}>
                  导出菜单图给家人
                </Button>
                {onOpenShare ? (
                  <Button variant="ghost" className="h-9 px-3 text-[13px]" onClick={onOpenShare}>
                    分享点菜链接
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div>
            {entries.map((entry) => {
              const recipeDish = recipesByDish.get(entry.dish.id);
              const variants: DishRecipeVariant[] = (recipeDish?.recipeVariants ?? []).filter(
                (v) => !v.isArchived,
              );
              return (
                <div key={entry.dish.id} className="flex gap-3 border-b border-border px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted ring-1 ring-inset ring-border/60">
                    <DishVisual photoUrl={entry.dish.photoUrl} category={entry.dish.category} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">
                        {entry.dish.name}
                      </p>
                      <button
                        type="button"
                        aria-label={`移除${entry.dish.name}`}
                        onClick={() => onRemove(entry.dish.id)}
                        className="shrink-0 rounded-md px-2 py-1 text-[12px] text-ink-soft transition-colors duration-150 hover:bg-muted hover:text-danger"
                      >
                        移除
                      </button>
                    </div>

                    {variants.length > 1 ? (
                      <select
                        aria-label={`${entry.dish.name}的做法`}
                        className={`${selectClass} mt-1.5 h-8 w-full text-[12.5px]`}
                        value={entry.recipeVariantId ?? ''}
                        onChange={(e) => onSetVariant(entry.dish.id, e.target.value || undefined)}
                      >
                        <option value="">家庭默认做法</option>
                        {variants
                          .filter((v) => !v.isDefault)
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                              {v.author ? `（${v.author.name}）` : ''}
                            </option>
                          ))}
                      </select>
                    ) : null}

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {QUICK_FLAVOR_TAGS.map((tag) => {
                        const active = hasFlavorTag(entry.note, tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSetNote(entry.dish.id, toggleFlavorTag(entry.note, tag))}
                            className={
                              'rounded-full border px-2 py-0.5 text-[11.5px] transition-colors duration-150 ' +
                              (active
                                ? 'border-warm/50 bg-warm-soft font-medium text-warm'
                                : 'border-border/80 bg-surface text-ink-soft hover:bg-muted')
                            }
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>

                    <Input
                      value={entry.note}
                      placeholder="备注：少放辣、多加醋…"
                      onChange={(event) => onSetNote(entry.dish.id, event.target.value)}
                      className="mt-1.5 h-8 text-[13px]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        {entries.length > 0 ? (
          <Button variant="ghost" className="h-10 px-3 text-[13px]" onClick={onClear}>
            清空
          </Button>
        ) : null}
        <Button
          className="ml-auto h-10 flex-1 lg:flex-none lg:px-6"
          disabled={entries.length === 0 || locked || submitting || !menuReady}
          onClick={onSubmit}
        >
          {locked ? '本餐已结束' : submitting ? '提交中…' : '提交菜单'}
        </Button>
      </div>
    </Card>
  );
}
