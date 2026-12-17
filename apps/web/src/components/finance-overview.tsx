import { useState } from 'react';
import type { FinanceAccount, FinanceSummary } from '@family/contracts';
import { accountBalanceText, creditDetail, yuan } from '../lib/queries';
import { BudgetBar } from './finance-budgets';
import { Button, EmptyState } from './ui';

const COLLAPSE_THRESHOLD = 7;
const COLLAPSED_COUNT = 6;
const FALLBACK_COLOR = '#69736D';

/**
 * 本月花销构成：横向分段比例条 + 各支出分类占比。点某一行直接切到「流水」并筛出该分类的支出。
 * 不超 7 项时全展开（不为省 1 行多放一个「展开」按钮）。
 */
function SpendingBreakdown({
  summary,
  onSelectCategory,
}: {
  summary: FinanceSummary;
  onSelectCategory: (categoryId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const items = [...summary.categorySpending]
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  if (items.length === 0) return null;

  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const collapsible = items.length > COLLAPSE_THRESHOLD;
  const visible = collapsible && !expanded ? items.slice(0, COLLAPSED_COUNT) : items;

  return (
    <div>
      <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-[0.015em] text-ink-soft">
        本月花销构成 · {items.length} 个分类
      </h2>
      <div className="surface-card overflow-hidden rounded-card border border-border/55 bg-surface">
        <div className="px-5 pb-3 pt-4">
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted p-0.5" aria-hidden>
            {items.map((item, index) => {
              const pct = total > 0 ? (item.amount / total) * 100 : 0;
              return (
                <span
                  key={item.category?.id ?? `uncategorized-${index}`}
                  className="h-full first:rounded-l-full last:rounded-r-full transition-[width] duration-200 ease-out"
                  style={{
                    width: `${Math.max(pct, 1.2)}%`,
                    backgroundColor: item.category?.color ?? FALLBACK_COLOR,
                  }}
                />
              );
            })}
          </div>
        </div>
        {visible.map((item, index) => {
          const name = item.category?.name ?? '未分类';
          const color = item.category?.color ?? FALLBACK_COLOR;
          const ratio = total > 0 ? Math.round((item.amount / total) * 1000) / 10 : 0;
          const categoryId = item.category?.id;
          const content = (
            <>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface" style={{ backgroundColor: color }} />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{name}</span>
              <span className="shrink-0 rounded-md bg-muted/75 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-ink-soft">
                {ratio}%
              </span>
              <span className="min-w-[78px] shrink-0 text-right text-[13.5px] font-semibold tabular-nums text-ink">
                {yuan(item.amount)}
              </span>
              {categoryId ? (
                <span aria-hidden className="ml-0.5 shrink-0 text-[13px] text-ink-soft">
                  ›
                </span>
              ) : null}
            </>
          );
          if (!categoryId) {
            return (
              <div
                key={`row-${index}`}
                className="flex items-center gap-2.5 border-t border-border/45 px-5 py-3"
              >
                {content}
              </div>
            );
          }
          return (
            <button
              key={categoryId}
              type="button"
              aria-label={`查看${name}流水`}
              className="flex w-full items-center gap-2.5 border-t border-border/45 px-5 py-3 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-muted/45 active:scale-[0.995]"
              onClick={() => onSelectCategory(categoryId)}
            >
              {content}
            </button>
          );
        })}
        {collapsible ? (
          <button
            type="button"
            className="w-full border-t border-border/70 bg-muted/20 px-4 py-2 text-center text-[12px] font-medium text-ink-soft transition-colors duration-150 hover:bg-muted/55 hover:text-ink"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? '收起' : `展开全部 ${items.length} 个分类`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function OverviewContent({
  summary,
  accounts,
  canManage,
  onOpenRecurring,
  onSelectCategory,
  onReconcile,
  onOpenBudgets,
}: {
  summary: FinanceSummary | undefined;
  accounts: FinanceAccount[];
  canManage: boolean;
  onOpenRecurring: () => void;
  onSelectCategory: (categoryId: string) => void;
  onReconcile?: (account: FinanceAccount) => void;
  onOpenBudgets?: () => void;
}) {
  if (accounts.length === 0) {
    return (
      <EmptyState
        emoji="💳"
        title="还没有财务账户"
        hint={
          canManage
            ? '先去「账户」建一个现金或银行卡账户，再开始记收支'
            : '让家庭管理员先建一个账户'
        }
      />
    );
  }

  const usable = accounts.filter((one) => one.isActive);
  const net = summary?.net ?? 0;
  const fixed = summary?.fixedCosts;
  const copyable = summary?.copyableBudgets ?? null;
  const budgetTotal = summary?.budgets.reduce((sum, item) => sum + item.amount, 0) ?? 0;
  const budgetSpent = summary?.budgets.reduce((sum, item) => sum + item.spent, 0) ?? 0;
  const budgetRatio = budgetTotal > 0 ? Math.min(100, Math.round((budgetSpent / budgetTotal) * 100)) : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3.5 lg:grid-cols-[1.35fr_1fr]">
        <div className="finance-hero-card surface-card flex flex-col justify-between rounded-card border border-border/55 p-5 sm:p-6">
          <div>
            <p className="text-[12.5px] font-semibold text-ink-soft">家里总余额</p>
            <p className="mt-1.5 text-[32px] font-bold leading-none tracking-[-0.04em] tabular-nums text-ink sm:text-[36px]">
              {yuan(summary?.totalBalance ?? 0)}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ink-soft">
              <span>
                本月收入 <strong className="ml-1 font-semibold tabular-nums text-accent">{yuan(summary?.income ?? 0)}</strong>
              </span>
              <span>
                本月结余{' '}
                <strong className={'ml-1 font-semibold tabular-nums ' + (net < 0 ? 'text-danger' : 'text-ink')}>
                  {yuan(net, true)}
                </strong>
              </span>
            </div>
          </div>
          {budgetTotal > 0 ? (
            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-ink-soft">
                <span>本月预算进度</span>
                <span className="tabular-nums">
                  {yuan(budgetSpent)} / {yuan(budgetTotal)}（{budgetRatio}%）
                </span>
              </div>
              <div className="h-[7px] overflow-hidden rounded-full bg-ink/[0.08]">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ease-out ${budgetSpent > budgetTotal ? 'bg-danger' : 'bg-accent'}`}
                  style={{ width: `${Math.max(budgetRatio, 2)}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
        <div className="surface-card flex flex-col justify-between rounded-card border border-border/55 bg-surface p-5 sm:p-6">
          <div>
            <p className="text-[12.5px] font-semibold text-ink-soft">本月支出</p>
            <p className="mt-1.5 text-[30px] font-bold leading-none tracking-[-0.04em] tabular-nums text-ink">
              {yuan(summary?.expense ?? 0)}
            </p>
          </div>
          <p className="mt-4 text-[12.5px] text-ink-soft">
            {summary?.categorySpending.length
              ? `共分布在 ${summary.categorySpending.filter((item) => item.amount > 0).length} 个支出分类`
              : '本月还没有支出记录'}
          </p>
        </div>
      </div>

      {summary ? (
        <SpendingBreakdown summary={summary} onSelectCategory={onSelectCategory} />
      ) : null}

      <div>
        <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-[0.015em] text-ink-soft">
          账户余额 · {usable.length} 个在用，总余额按全部账户算
        </h2>
        {/* 停用的账户也列出来：总余额是按全部账户算的，只显示在用的会对不上账 */}
        <div className="surface-card overflow-hidden rounded-card border border-border/55 bg-surface">
          {usable.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-ink-soft">
              账户都停用了。去「账户」里启用一个，才能继续记账。
            </p>
          ) : null}
          {accounts.map((one, index) => (
            <div
              key={one.id}
              className={
                'flex items-center gap-3 px-5 py-3.5 transition-colors duration-150 hover:bg-muted/25 ' +
                (index || usable.length === 0 ? 'border-t border-border/45' : '')
              }
            >
              <span
                aria-hidden="true"
                className={
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-xs font-semibold ' +
                  (one.type === 'credit' ? 'tint-amber' : 'tint-pine')
                }
              >
                {one.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{one.name}</p>
                {creditDetail(one) ? (
                  <p className="truncate text-[12px] text-ink-soft">{creditDetail(one)}</p>
                ) : null}
              </div>
              {one.isActive ? null : (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-ink-soft">
                  已停用
                </span>
              )}
              <span
                className={
                  'shrink-0 text-[14.5px] font-semibold tabular-nums ' +
                  (one.balance < 0 ? 'text-danger' : one.isActive ? 'text-ink' : 'text-ink-soft')
                }
              >
                {accountBalanceText(one)}
              </span>
              {canManage && one.isActive && onReconcile ? (
                <Button
                  variant="ghost"
                  className="h-7 shrink-0 rounded-full bg-muted/65 px-2.5 text-[12px]"
                  aria-label={`核对${one.name}余额`}
                  onClick={() => onReconcile(one)}
                >
                  核对
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {fixed && fixed.total > 0 ? (
        <div>
          <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-[0.015em] text-ink-soft">固定支出</h2>
          <div className="surface-card flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-border/55 bg-surface px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-[14px]">
                每月约 <span className="font-semibold tabular-nums">{yuan(fixed.total)}</span>
              </p>
              <p className="mt-0.5 text-[12px] text-ink-soft">
                周期账单 {yuan(fixed.recurring)} · 资产续费 {yuan(fixed.assets)}（订阅类资产按续费周期折算）
              </p>
            </div>
            <Button variant="ghost" className="h-8 rounded-full px-3 text-[13px] text-accent" onClick={onOpenRecurring}>
              看固定支出 ›
            </Button>
          </div>
        </div>
      ) : null}

      {summary?.budgets.length ? (
        <div>
          <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-[0.015em] text-ink-soft">本月预算</h2>
          <div className="surface-card overflow-hidden rounded-card border border-border/55 bg-surface">
            {summary.budgets.map((budget, index) => (
              <div
                key={budget.id}
                className={'px-4 py-3 ' + (index ? 'border-t border-border/70' : '')}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: budget.category.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">
                    {budget.category.name}
                  </span>
                  <span
                    className={
                      'shrink-0 text-[12px] font-medium tabular-nums ' +
                      (budget.ratio > 100 ? 'text-danger' : 'text-ink-soft')
                    }
                  >
                    {yuan(budget.spent)} / {yuan(budget.amount)}
                  </span>
                </div>
                <BudgetBar ratio={budget.ratio} />
              </div>
            ))}
          </div>
        </div>
      ) : canManage && copyable && onOpenBudgets ? (
        <div>
          <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-[0.015em] text-ink-soft">本月预算</h2>
          <div className="surface-card flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-border/55 bg-surface px-5 py-3.5">
            <p className="min-w-0 flex-1 text-[13px] text-ink-soft">
              这个月还没设预算，可以一键沿用之前设过的 {copyable.count} 项分类预算。
            </p>
            <Button variant="ghost" className="h-8 rounded-full px-3 text-[13px] text-accent" onClick={onOpenBudgets}>
              去设预算 ›
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
