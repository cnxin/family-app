import { useEffect, useState } from 'react';
import { MEAL_TYPES, type MenuItem } from '@family/contracts';
import { Link } from 'react-router-dom';
import {
  MEAL_LABELS,
  useGenerateShoppingList,
  useMembers,
  useMenuMutations,
  useMenusOfDate,
} from '../lib/queries';
import { useHouseholdToday } from '../lib/use-household-today';
import { useMealDeepLink } from '../lib/meal-deep-link';
import { pushToast } from '../lib/toast';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { useAuth } from '../lib/auth';
import { Button, EmptyState, Page, Panel } from '../components/ui';
import { MenuPosterDialog } from '../components/menu-poster-dialog';
import { MenuShareDialog } from '../components/menu-share-dialog';
import { PendingShareRequests } from '../components/pending-share-requests';
import { KitchenRejectBar } from '../components/kitchen-item';
import { MealSection } from '../components/kitchen-meal-section';

export function KitchenPage() {
  const { session } = useAuth();
  const today = useHouseholdToday();
  const { date, setDate, locate } = useMealDeepLink(today);
  const [rejecting, setRejecting] = useState<{ item: MenuItem; reason: string } | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [generatedShopping, setGeneratedShopping] = useState<{ date: string; count: number } | null>(null);

  const menus = useMenusOfDate(date);
  useEffect(() => {
    locate(!menus.isPending);
  }, [locate, menus.isPending, menus.data]);
  const members = useMembers();
  const generate = useGenerateShoppingList();
  const { updateItem } = useMenuMutations(date);

  const memberId = session?.member.id ?? '';
  const anyItems = (menus.data ?? []).some((menu) => menu.items.length > 0);

  return (
    <Page
      title="菜单安排"
      subtitle="分配主厨、认领菜品并查看进度"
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
            disabled={!anyItems}
            onClick={() => setPosterOpen(true)}
          >
            导出菜单图
          </Button>
          <Button
            variant="outline"
            className="h-9 px-3 text-[13px]"
            disabled={generate.isPending || !anyItems}
            onClick={() =>
              generate.mutate(date, {
                onSuccess: (list) => {
                  if (list.length > 0) {
                    setGeneratedShopping({ date, count: list.length });
                  }
                  pushToast(
                    list.length
                      ? `清单已生成：共 ${list.length} 项食材，去「购物清单」看`
                      : '接单的菜都不缺食材（常备调料不进清单）',
                    undefined,
                    'success',
                  );
                },
              })
            }
          >
            {generate.isPending ? '生成中…' : '生成购物清单'}
          </Button>
          <Link
            to={`/eat/order?date=${date}`}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-accent transition-colors duration-150 hover:bg-muted"
          >
            ← 回去点菜
          </Link>
        </div>
      }
      toolbar={
        <div className="flex flex-col gap-2">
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
          </div>
          {generatedShopping && generatedShopping.date === date ? (
            <div
              role="status"
              data-kitchen-shopping-banner
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-accent/35 bg-accent-soft/55 px-3.5 py-2 text-[13px] text-ink"
            >
              <span>
                <span className="text-accent">✓</span> 已生成 {generatedShopping.count} 项待买食材
              </span>
              <div className="flex items-center gap-2">
                <Link
                  to={`/house/shopping?date=${generatedShopping.date}`}
                  className="rounded-full bg-accent px-3 py-1 text-[12px] font-semibold text-on-accent hover:opacity-90"
                >
                  去购物清单查看 →
                </Link>
                <button
                  type="button"
                  aria-label="关闭购物清单提示"
                  onClick={() => setGeneratedShopping(null)}
                  className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
                >
                  ✕
                </button>
              </div>
            </div>
          ) : null}
          <PendingShareRequests date={date} />
        </div>
      }
    >
      <Panel className="bg-muted/20 p-3.5 sm:p-4">
        <QueryFrame query={menus} skeleton={<ListSkeleton rows={4} />}>
          {!anyItems ? (
            <div className="flex flex-col items-center pb-4">
              <EmptyState emoji="🍳" title="这天还没有安排" hint="选一餐直接去点菜吧" />
              <div className="flex flex-wrap justify-center gap-2">
                {MEAL_TYPES.map((meal) => (
                  <Link
                    key={meal}
                    to={`/eat/order?date=${date}&meal=${meal}`}
                    data-kitchen-empty-order={meal}
                    className="rounded-full border border-accent/35 bg-accent-soft/55 px-3.5 py-1.5 text-[13px] font-semibold text-accent transition-colors duration-150 hover:bg-accent hover:text-on-accent"
                  >
                    点{MEAL_LABELS[meal]} →
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            // 宽屏一餐一行会把右边空出来，排两列
            <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
              {(menus.data ?? []).map((menu) => (
                <MealSection
                  key={menu.id}
                  menu={menu}
                  members={members.data ?? []}
                  memberId={memberId}
                  date={date}
                  onReject={(item) => setRejecting({ item, reason: '' })}
                />
              ))}
            </div>
          )}
        </QueryFrame>
      </Panel>

      {rejecting ? (
        <KitchenRejectBar
          item={rejecting.item}
          reason={rejecting.reason}
          pending={updateItem.isPending}
          onChangeReason={(reason) => setRejecting({ ...rejecting, reason })}
          onConfirm={() =>
            updateItem.mutate(
              {
                id: rejecting.item.id,
                body: {
                  status: 'rejected',
                  ...(rejecting.reason.trim() ? { reason: rejecting.reason.trim() } : {}),
                },
              },
              { onSuccess: () => setRejecting(null) },
            )
          }
          onCancel={() => setRejecting(null)}
        />
      ) : null}

      {posterOpen ? (
        <MenuPosterDialog
          date={date}
          initialScope="day"
          dayMenus={menus.data ?? []}
          onClose={() => setPosterOpen(false)}
        />
      ) : null}
      {shareOpen ? (
        <MenuShareDialog date={date} onClose={() => setShareOpen(false)} />
      ) : null}
    </Page>
  );
}
