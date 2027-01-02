import { useEffect, useMemo, useState } from 'react';
import { isDateOnly } from '@family/shared';
import type { ShoppingItem } from '@family/contracts';
import { Link, useSearchParams } from 'react-router-dom';
import { useHouseholdToday } from '../lib/use-household-today';
import {
  useDeleteShoppingItem,
  useGenerateShoppingList,
  useShoppingList,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { QueryFailure, StaleNotice } from '../components/query-state';
import { Button, Dialog, EmptyState, Page, Panel, Segmented } from '../components/ui';
import { ShoppingItemRow, ShoppingManualAdd, shoppingItemName } from '../components/shopping-parts';
import { StockDialog } from '../components/stock-dialog';
import { ListSkeleton } from '../components/skeleton';

type ShoppingFilter = 'all' | 'unchecked';

const NO_ITEMS: ShoppingItem[] = [];

export function ShoppingView() {
  const today = useHouseholdToday();
  const [params, setParams] = useSearchParams();
  const isCreating = params.get('create') === '1';
  const dateParam = !isCreating ? params.get('date')?.trim() : null;
  const validDateParam = dateParam && isDateOnly(dateParam) ? dateParam : null;
  const [date, setDate] = useState(() => validDateParam ?? today);
  const [consumedDate, setConsumedDate] = useState<string | null>(validDateParam);
  if (validDateParam && consumedDate !== validDateParam) {
    setConsumedDate(validDateParam);
    setDate(validDateParam);
  }
  useEffect(() => {
    if (isCreating || !params.has('date')) return;
    const next = new URLSearchParams(params);
    next.delete('date');
    setParams(next, { replace: true });
  }, [isCreating, params, setParams]);
  const [filter, setFilter] = useState<ShoppingFilter>('all');
  const [stocking, setStocking] = useState<ShoppingItem | null>(null);
  const [deleting, setDeleting] = useState<ShoppingItem | null>(null);
  const [clearingBought, setClearingBought] = useState(false);
  const [clearingBusy, setClearingBusy] = useState(false);

  const list = useShoppingList(date);
  const remove = useDeleteShoppingItem();
  const generate = useGenerateShoppingList();

  const items = list.data ?? NO_ITEMS;
  const done = items.filter((item) => item.checked).length;
  const clearableChecked = useMemo(
    () => items.filter((item) => item.checked && !item.inventoryConfirmation),
    [items],
  );
  const stockedCheckedCount = done - clearableChecked.length;
  const visibleItems = useMemo(
    () => (filter === 'unchecked' ? items.filter((item) => !item.checked) : items),
    [filter, items],
  );

  // 分组照旧客户端：维护耗材单独一组，其余按食材分类，手动项兜底
  const groups = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of visibleItems) {
      const key =
        item.source === 'maintenance'
          ? '维护耗材'
          : (item.ingredient?.category ?? '手动添加');
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()];
  }, [visibleItems]);

  async function clearBoughtItems() {
    if (!clearableChecked.length || clearingBusy) return;
    setClearingBusy(true);
    try {
      const results = await Promise.allSettled(
        clearableChecked.map((item) => remove.mutateAsync(item.id)),
      );
      const ok = results.filter((one) => one.status === 'fulfilled').length;
      const failed = results.length - ok;
      setClearingBought(false);
      if (ok > 0 && failed === 0) {
        pushToast(`已清理 ${ok} 项已买物品`, undefined, 'success');
      } else if (ok > 0) {
        pushToast(`已清理 ${ok} 项，${failed} 项未能移除`, undefined, 'info');
      } else {
        pushToast('清理未成功，请稍后再试', undefined, 'error');
      }
    } finally {
      setClearingBusy(false);
    }
  }

  return (
    <Page
      title="购物清单"
      subtitle="这天要买什么，买回来记得入库"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {clearableChecked.length > 0 ? (
            <Button
              variant="outline"
              className="h-9 px-3 text-[13px]"
              data-shopping-clear-bought
              onClick={() => setClearingBought(true)}
            >
              清理已买 {clearableChecked.length} 项
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="h-9 px-3 text-[13px]"
            disabled={generate.isPending}
            onClick={() =>
              generate.mutate(date, {
                onSuccess: (next) =>
                  pushToast(
                    next.length
                      ? `清单已刷新：共 ${next.length} 项`
                      : '这天接单的菜都不缺食材（常备调料不进清单）',
                    undefined,
                    'success',
                  ),
              })
            }
          >
            {generate.isPending ? '生成中…' : '按菜单重算'}
          </Button>
        </div>
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="选择日期"
            value={date}
            onChange={(event) => event.target.value && setDate(event.target.value)}
            className="h-9 rounded-lg border border-border bg-surface px-2 text-[13px] text-ink hover:border-ink-soft/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
          {date === today ? null : (
            <Button variant="ghost" className="h-9 px-2 text-[13px]" onClick={() => setDate(today)}>
              回今天
            </Button>
          )}
          {items.length ? (
            <>
              <Segmented<ShoppingFilter>
                label="购物筛选"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'unchecked', label: `只看未买 (${items.length - done})` },
                ]}
              />
              <div className="flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-[12.5px] font-medium tabular-nums text-ink-soft ring-1 ring-inset ring-border/75">
                <span aria-hidden="true" className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-accent transition-[width] duration-200 ease-out"
                    style={{ width: `${Math.round((done / items.length) * 100)}%` }}
                  />
                </span>
                <span>已买 {done}/{items.length}</span>
              </div>
            </>
          ) : null}
        </div>
      }
    >
      <Panel title={filter === 'unchecked' ? `${visibleItems.length} 件待买` : `${items.length} 件要买`}>
        {list.isPending ? (
          <div className="p-3">
            <ListSkeleton rows={4} />
          </div>
        ) : list.isError && list.data === undefined ? (
          <QueryFailure onRetry={() => void list.refetch()} />
        ) : (
          <>
          {list.isError ? <StaleNotice onRetry={() => void list.refetch()} /> : null}
          {!items.length ? (
            <EmptyState
              emoji="🧾"
              title="清单是空的"
              hint={
                <>
                  去
                  <Link to="/eat/kitchen" className="mx-1 font-medium text-accent hover:underline">
                    厨房
                  </Link>
                  接单后生成，或在右边手动添加
                </>
              }
            />
          ) : !visibleItems.length ? (
            <EmptyState
              emoji="🎉"
              title="这天的采购都买齐了"
              hint="切回「全部」可查看已买物品或办理入库"
            />
          ) : (
            groups.map(([category, rows]) => (
              <div key={category}>
                <p className="sticky top-0 z-10 border-b border-border/70 bg-muted/45 px-4 py-1.5 text-[11.5px] font-semibold tracking-wide text-ink-soft backdrop-blur-md">
                  {category}
                </p>
                {rows.map((item) => (
                  <ShoppingItemRow
                    key={item.id}
                    item={item}
                    onStock={() => setStocking(item)}
                    onDelete={() => setDeleting(item)}
                  />
                ))}
              </div>
            ))
          )}
          </>
        )}
      </Panel>

      <aside className="min-w-0 lg:w-[320px] lg:flex-none">
        <ShoppingManualAdd date={date} onPickDate={setDate} />
      </aside>

      {stocking ? <StockDialog item={stocking} onClose={() => setStocking(null)} /> : null}

      {deleting ? (
        <Dialog
          title={`删除「${shoppingItemName(deleting)}」`}
          onClose={() => setDeleting(null)}
          maxWidth={380}
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setDeleting(null)}>
                取消
              </Button>
              <Button
                className="flex-1 bg-danger text-on-danger"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(deleting.id, {
                    onSuccess: () => {
                      pushToast(`已删除「${shoppingItemName(deleting)}」`, undefined, 'success');
                      setDeleting(null);
                    },
                  })
                }
              >
                删除
              </Button>
            </div>
          }
        >
          <p className="text-sm text-ink-soft">
            {deleting.source === 'auto'
              ? '这是按菜单自动生成的一项，删掉之后「按菜单重算」还会再出现。'
              : '删掉后不可恢复。'}
          </p>
        </Dialog>
      ) : null}

      {clearingBought ? (
        <Dialog
          title={`清理 ${clearableChecked.length} 项已买物品？`}
          onClose={() => !clearingBusy && setClearingBought(false)}
          maxWidth={400}
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" disabled={clearingBusy} onClick={() => setClearingBought(false)}>
                取消
              </Button>
              <Button
                className="flex-1 bg-danger text-on-danger"
                disabled={clearingBusy}
                onClick={() => void clearBoughtItems()}
              >
                {clearingBusy ? '清理中…' : '确认清理'}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">
            <p>
              将从清单移除「{clearableChecked.slice(0, 4).map(shoppingItemName).join('、')}
              {clearableChecked.length > 4 ? `」等 ${clearableChecked.length} 项` : '」'}已勾选但无需入库的物品。
            </p>
            {stockedCheckedCount > 0 ? (
              <p className="text-[12.5px]">
                另有 {stockedCheckedCount} 项已确认入库，会作为台账凭证保留；若只想看没买的，可切换「只看未买」。
              </p>
            ) : null}
          </div>
        </Dialog>
      ) : null}
    </Page>
  );
}
