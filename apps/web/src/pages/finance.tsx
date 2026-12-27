import { useHouseholdToday } from '../lib/use-household-today';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isDateOnly } from '@family/shared';
import type { FinanceAccount, FinanceTransactionType } from '@family/contracts';
import { apiBlob } from '../lib/api';
import { useCreateIntent } from '../lib/create-intent';
import {
  monthLabel,
  shiftMonth,
  useFinanceAccounts,
  useFinanceCategories,
  useFinanceRecurring,
  useFinanceSummary,
  useMembers,
} from '../lib/queries';
import { useAuth } from '../lib/auth';
import { pushToast } from '../lib/toast';
import { AccountsPanel } from '../components/finance-accounts';
import { BudgetsPanel } from '../components/finance-budgets';
import { CategoriesPanel } from '../components/finance-categories';
import { ImportDialog } from '../components/finance-import';
import { ImportHistory } from '../components/finance-import-history';
import { LedgerPanel } from '../components/finance-ledger';
import type { LedgerFilters } from '../components/finance-ledger-filters';
import { OverviewContent } from '../components/finance-overview';
import { ReconcileAccountDialog } from '../components/finance-reconcile';
import { RecurringPanel } from '../components/finance-recurring';
import { TransactionForm, type TransactionFormDraft } from '../components/finance-transaction-form';
import { QueryFrame } from '../components/query-state';
import { ListSkeleton } from '../components/skeleton';
import { Button, Page, Segmented } from '../components/ui';

type View = 'overview' | 'ledger' | 'recurring' | 'budgets' | 'accounts';
const VIEWS: readonly View[] = ['overview', 'ledger', 'recurring', 'budgets', 'accounts'];
const FINANCE_CREATE_KEYS = ['amount', 'title', 'date'] as const;

export function FinancePage() {
  const { session } = useAuth();
  const canManage = session?.member.role !== 'member';

  const today = useHouseholdToday();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  // 留意里「去看看」带 ?view=recurring 进来；预算、账户成员看不到，带了也回概览
  const [params] = useSearchParams();
  const [view, setView] = useState<View>(() => {
    const wanted = params.get('view') as View | null;
    if (!wanted || !VIEWS.includes(wanted)) return 'overview';
    return !canManage && (wanted === 'budgets' || wanted === 'accounts') ? 'overview' : wanted;
  });
  const [ledgerPreset, setLedgerPreset] = useState<{
    key: number;
    type: FinanceTransactionType | 'all';
    filters: LedgerFilters;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reconciling, setReconciling] = useState<FinanceAccount | null>(null);
  const [initialMode, setInitialMode] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [draft, setDraft] = useState<TransactionFormDraft & { key: number }>({ key: 0 });
  // 留意里信用卡「去还款」带 kind=transfer；⌘K 第 0 档可额外带 amount / title / date 预填
  useCreateIntent((kind, search) => {
    setInitialMode(kind === 'income' ? 'income' : kind === 'transfer' ? 'transfer' : 'expense');
    const date = search.get('date')?.trim();
    const validDate = date && isDateOnly(date) ? date : undefined;
    if (validDate && validDate.slice(0, 7) <= currentMonth) setMonth(validDate.slice(0, 7));
    setDraft((prev) => ({
      key: prev.key + 1,
      amount: search.get('amount')?.trim() || undefined,
      title: search.get('title')?.trim() || undefined,
      occurredOn: validDate,
    }));
    setRecording(true);
  }, FINANCE_CREATE_KEYS);

  const summary = useFinanceSummary(month);
  const accounts = useFinanceAccounts();
  const categories = useFinanceCategories();
  const recurring = useFinanceRecurring();
  const members = useMembers();

  const rows = accounts.data ?? [];
  const usable = rows.filter((one) => one.isActive);

  function switchView(next: View) {
    setLedgerPreset(null);
    setView(next);
  }

  function openCategoryLedger(categoryId: string) {
    setLedgerPreset((current) => ({
      key: (current?.key ?? 0) + 1,
      type: 'expense',
      filters: { categoryId },
    }));
    setView('ledger');
  }

  async function downloadBeancount() {
    setExporting(true);
    try {
      const blob = await apiBlob('/finance/export/beancount');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `family-ledger-${today}.beancount`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      pushToast('已导出 Beancount 账本文件', undefined, 'success');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : '导出失败', undefined, 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Page
      title="家庭财务"
      subtitle="家里共用的账本、账户余额和月度预算"
      actions={
        <div className="flex gap-2">
          {/* 导入算记账（record_finance），成员也能导；只在「流水」分段出现 */}
          {view === 'ledger' ? (
            <Button
              variant="outline"
              className="h-9 px-3 text-[13px]"
              disabled={usable.length === 0}
              onClick={() => setImporting(true)}
            >
              导入账单
            </Button>
          ) : view === 'overview' || view === 'accounts' ? (
            <Button
              variant="outline"
              className="h-9 px-3 text-[13px]"
              disabled={rows.length === 0 || exporting}
              onClick={() => void downloadBeancount()}
            >
              {exporting ? '导出中…' : '导出账本'}
            </Button>
          ) : null}
          <Button
            className="h-9 px-3 text-[13px]"
            disabled={usable.length === 0}
            onClick={() => setRecording(true)}
          >
            + 记一笔
          </Button>
        </div>
      }
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <div className="surface-card flex items-center gap-0.5 rounded-full border border-border/55 bg-surface p-1">
            <Button
              variant="ghost"
              className="h-8 w-8 rounded-full p-0 text-[14px]"
              aria-label="上个月"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              ‹
            </Button>
            <span className="min-w-[92px] px-1 text-center text-[13px] font-semibold tabular-nums">
              {monthLabel(month)}
            </span>
            <Button
              variant="ghost"
              className="h-8 w-8 rounded-full p-0 text-[14px]"
              aria-label="下个月"
              disabled={month >= currentMonth}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              ›
            </Button>
          </div>
          <Segmented
            value={view}
            onChange={switchView}
            options={[
              { value: 'overview' as const, label: '概览' },
              { value: 'ledger' as const, label: '流水' },
              // 固定支出成员也能看（只读 + 到期点「已付」）
              { value: 'recurring' as const, label: '固定支出' },
              // 预算、账户与分类只有管理员能管，成员不出这两个分段
              ...(canManage
                ? [
                    { value: 'budgets' as const, label: '预算' },
                    { value: 'accounts' as const, label: '账户' },
                  ]
                : []),
            ]}
          />
        </div>
      }
    >
      {view === 'ledger' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <LedgerPanel
            key={ledgerPreset?.key ?? 0}
            month={month}
            canManage={canManage}
            memberId={session?.member.id}
            accounts={rows}
            categories={categories.data ?? []}
            members={members.data ?? []}
            initialType={ledgerPreset?.type}
            initialFilters={ledgerPreset?.filters}
          />
          <ImportHistory />
        </div>
      ) : view === 'recurring' ? (
        <QueryFrame queries={[recurring, accounts, categories]} skeleton={<ListSkeleton rows={4} />}>
          <RecurringPanel
            rows={recurring.data ?? []}
            accounts={rows}
            categories={categories.data ?? []}
            canManage={canManage}
          />
        </QueryFrame>
      ) : view === 'budgets' ? (
        <QueryFrame queries={[summary, categories]} skeleton={<ListSkeleton rows={4} />}>
          <BudgetsPanel
            month={month}
            categories={categories.data ?? []}
            budgets={summary.data?.budgets ?? []}
            copyable={summary.data?.copyableBudgets ?? null}
            canManage={canManage}
          />
        </QueryFrame>
      ) : view === 'accounts' ? (
        <QueryFrame queries={[accounts, categories]} skeleton={<ListSkeleton rows={4} />}>
          <>
            <AccountsPanel accounts={rows} canManage={canManage} />
            <aside className="flex shrink-0 flex-col lg:w-[320px]">
              <CategoriesPanel categories={categories.data ?? []} canManage={canManage} />
            </aside>
          </>
        </QueryFrame>
      ) : (
        <div className="min-w-0 flex-1">
          <QueryFrame queries={[summary, accounts]} skeleton={<ListSkeleton rows={4} />}>
            <OverviewContent
              summary={summary.data}
              accounts={rows}
              canManage={canManage}
              onOpenRecurring={() => switchView('recurring')}
              onSelectCategory={openCategoryLedger}
              onReconcile={setReconciling}
              onOpenBudgets={() => switchView('budgets')}
            />
          </QueryFrame>
        </div>
      )}

      {reconciling ? (
        <ReconcileAccountDialog account={reconciling} onClose={() => setReconciling(null)} />
      ) : null}

      {importing ? (
        <ImportDialog
          accounts={rows}
          categories={categories.data ?? []}
          onClose={() => setImporting(false)}
          onDone={(statementMonth) => {
            if (statementMonth && statementMonth <= currentMonth) setMonth(statementMonth);
          }}
        />
      ) : null}

      {recording ? (
        <TransactionForm
          key={draft.key}
          month={month}
          accounts={rows}
          categories={categories.data ?? []}
          initialMode={initialMode}
          initialDraft={draft}
          onClose={() => setRecording(false)}
        />
      ) : null}
    </Page>
  );
}
