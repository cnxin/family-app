import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { MemberProfile, Menu, MenuItem } from '@family/contracts';
import { MemberAvatar } from './visuals';
import {
  MEAL_LABELS,
  useConfirmConsumption,
  useMenuEvents,
  useMenuInventoryPreview,
  useMenuMutations,
} from '../lib/queries';
import { pushToast } from '../lib/toast';
import { QueryFrame } from './query-state';
import { ListSkeleton } from './skeleton';
import { Button, Card } from './ui';
import {
  actionsFor,
  EventLine,
  ItemDetail,
  StatusChip,
  type ItemAction,
} from './kitchen-item';

const MEAL_DOT = { breakfast: 'bg-warm/80', lunch: 'bg-accent/85', dinner: 'bg-ink-soft/70' } as const;

export function MealSection({
  menu,
  members,
  memberId,
  date,
  onReject,
}: {
  menu: Menu;
  members: MemberProfile[];
  memberId: string;
  date: string;
  onReject: (item: MenuItem) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const { updateItem, assignChef, complete } = useMenuMutations(date);
  const events = useMenuEvents(menu.id, showLog);
  const locked = menu.status === 'done';
  const preview = useMenuInventoryPreview(menu.id, locked);
  const confirm = useConfirmConsumption();

  const active = menu.items.filter((item) => item.status !== 'rejected');
  const doneCount = active.filter((item) => item.status === 'done').length;
  const remaining = active.length - doneCount;
  const canComplete = active.length > 0 && remaining === 0;
  const orderMealHref = `/eat/order?date=${date}&meal=${menu.mealType}`;

  function runAction(item: MenuItem, action: ItemAction) {
    if (action.key === 'reject') return onReject(item);
    navigator.vibrate?.(8);
    updateItem.mutate({
      id: item.id,
      body: {
        ...(action.status ? { status: action.status } : {}),
        ...(action.claim ? { assignedToId: memberId } : {}),
      },
    });
  }

  return (
    <section id={`meal-${menu.mealType}`}>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${MEAL_DOT[menu.mealType]}`} />
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{MEAL_LABELS[menu.mealType]}</h2>
        </div>
        <div className="flex items-center gap-2">
          {!locked && active.length > 0 ? (
            <span aria-hidden="true" className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-border/60 sm:inline-flex">
              <span
                className="h-full rounded-full bg-accent transition-[width] duration-200 ease-out"
                style={{ width: `${Math.round((doneCount / active.length) * 100)}%` }}
              />
            </span>
          ) : null}
          <span className="text-xs font-medium tabular-nums text-ink-soft">
            {locked
              ? menu.completedBy
                ? `${menu.completedBy.name} 已锁定`
                : '已锁定'
              : active.length === 0
                ? '还没人点菜'
                : remaining === 0
                  ? '都上桌了'
                  : `${doneCount} / ${active.length} 已上桌`}
          </span>
          {!locked ? (
            <Link
              to={orderMealHref}
              data-kitchen-order-meal={menu.mealType}
              className="rounded-full border border-accent/30 bg-accent-soft/45 px-2.5 py-0.5 text-[12px] font-semibold text-accent transition-colors duration-150 hover:bg-accent hover:text-on-accent"
            >
              {active.length === 0 ? '去点菜 →' : '+ 加菜'}
            </Link>
          ) : null}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/70 bg-muted/20 px-4 py-3">
          <span className="text-[12px] font-medium text-ink-soft">本餐主厨</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface py-0.5 pl-1.5 pr-2.5 text-[13px] font-medium ring-1 ring-inset ring-border/75">
            {menu.chef ? (
              <>
                <MemberAvatar avatar={menu.chef.avatarEmoji} size="xs" />
                <span>{menu.chef.name}</span>
              </>
            ) : (
              <span className="px-1">未指定</span>
            )}
          </span>
          {!locked ? (
            <div className="ml-auto flex flex-wrap gap-1.5">
              {members.map((member) => {
                const isChef = menu.chefId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={isChef}
                    disabled={assignChef.isPending}
                    onClick={() => {
                      navigator.vibrate?.(8);
                      assignChef.mutate({ menuId: menu.id, chefId: isChef ? null : member.id });
                    }}
                    className={
                      'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px] ' +
                      'transition-[background-color,border-color,transform] duration-150 active:scale-95 ' +
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ' +
                      (isChef
                        ? 'border-accent bg-accent-soft font-semibold text-accent'
                        : 'border-border/85 bg-surface text-ink-soft hover:bg-muted')
                    }
                  >
                    <MemberAvatar avatar={member.avatarEmoji} size="xs" />
                    {member.name}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {menu.items.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-ink-soft">
            <span>这一餐还没人点菜</span>
            {!locked ? (
              <Link
                to={orderMealHref}
                className="text-[13px] font-medium text-accent hover:underline"
              >
                去点{MEAL_LABELS[menu.mealType]} →
              </Link>
            ) : null}
          </div>
        ) : (
          menu.items.map((item, index) => {
            const open = expanded === item.id;
            const actions = actionsFor(item, memberId, locked);
            return (
              <div key={item.id} className={index ? 'border-t border-border/70' : ''}>
                <div className="flex min-h-[56px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors duration-150 hover:bg-muted/25">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    aria-expanded={open}
                    className="min-w-0 flex-1 text-left text-[15px] transition-colors duration-150 hover:text-accent"
                  >
                    <span className={item.status === 'rejected' ? 'text-ink-soft line-through' : 'font-medium text-ink'}>
                      {item.dish.name}
                    </span>
                    {item.note ? (
                      <span className="ml-2 rounded-md bg-warm-soft/80 px-1.5 py-0.5 text-[11.5px] text-warm">
                        “{item.note}”
                      </span>
                    ) : null}
                    <span className="ml-2 text-[11px] text-ink-soft">{open ? '收起' : '详情'}</span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-soft">
                      {item.requestedBy.name}点的
                      {item.assignedTo ? ` · ${item.assignedTo.name}做` : ''}
                      {item.statusReason ? ` · ${item.statusReason}` : ''}
                    </span>
                  </button>
                  <StatusChip status={item.status} />
                  {actions.map((action) => (
                    <Button
                      key={action.key}
                      variant={action.danger ? 'ghost' : 'outline'}
                      className={
                        'h-8 shrink-0 rounded-full px-3 text-[12.5px] ' +
                        (action.danger
                          ? 'text-ink-soft hover:text-danger'
                          : 'border-accent/30 bg-accent-soft/45 font-semibold text-accent hover:bg-accent hover:text-on-accent')
                      }
                      disabled={updateItem.isPending}
                      onClick={() => runAction(item, action)}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
                {open ? (
                  <ItemDetail item={item} locked={locked} members={members} update={updateItem} />
                ) : null}
              </div>
            );
          })
        )}

        {!locked && active.length > 0 ? (
          <div className="border-t border-border px-4 py-3">
            <Button
              variant="outline"
              className="h-9 w-full text-[13px]"
              disabled={!canComplete || complete.isPending}
              onClick={() => complete.mutate(menu.id)}
            >
              {complete.isPending ? '结束中…' : '结束并锁定'}
            </Button>
            <p className="mt-2 text-center text-[12px] text-ink-soft">
              {canComplete
                ? '结束后这餐的主厨、菜品和状态将变为只读'
                : `还有 ${remaining} 道没上桌，上桌或划掉之后才能结束`}
            </p>
          </div>
        ) : null}

        {locked && preview.data ? (
          <div className="border-t border-border px-4 py-3">
            {preview.data.confirmed ? (
              <p className="text-[13px] text-ink-soft">
                已确认扣库{preview.data.reversed ? '（后来撤销过）' : ''}
              </p>
            ) : preview.data.rows.length === 0 ? (
              <p className="text-[13px] text-ink-soft">本餐没有可匹配扣减的库存项</p>
            ) : (
              <>
                <p className="mb-2 text-[12px] font-medium text-ink-soft">这一餐会扣掉</p>
                <div className="flex flex-col gap-1 text-[13px]">
                  {preview.data.rows.map((row) => (
                    <div key={row.ingredientId} className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        {row.inventoryItemName ?? row.ingredientName}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-ink-soft">
                        {row.status === 'ready'
                          ? `${row.quantityBefore} → ${row.quantityAfter} ${row.unit}`
                          : row.status === 'missing_inventory'
                            ? '未建库存，跳过'
                            : row.status === 'unit_mismatch'
                              ? `单位对不上（要 ${row.unit}）`
                              : `库存不够（要 ${row.quantity} ${row.unit}）`}
                      </span>
                    </div>
                  ))}
                </div>
                <Button
                  className="mt-3 h-9 w-full text-[13px]"
                  disabled={!preview.data.canConfirm || confirm.isPending}
                  onClick={() =>
                    confirm.mutate(menu.id, {
                      onSuccess: () => pushToast('已确认扣库，库存流水里能看到', undefined, 'success'),
                    })
                  }
                >
                  {confirm.isPending ? '扣库中…' : '确认扣库'}
                </Button>
              </>
            )}
          </div>
        ) : null}
      </Card>

      <div className="mt-1.5">
        <Button
          variant="ghost"
          className="h-8 px-2 text-[13px]"
          aria-expanded={showLog}
          onClick={() => setShowLog((value) => !value)}
        >
          {showLog ? '收起操作历史' : '看操作历史'}
        </Button>
        {showLog ? (
          <Card className="mt-1 divide-y divide-border">
            <QueryFrame query={events} skeleton={<ListSkeleton rows={2} />}>
              {(events.data ?? []).length === 0 ? (
                <p className="px-4 py-3 text-[13px] text-ink-soft">暂无记录</p>
              ) : (
                (events.data ?? []).map((event) => <EventLine key={event.id} event={event} />)
              )}
            </QueryFrame>
          </Card>
        ) : null}
      </div>
    </section>
  );
}
