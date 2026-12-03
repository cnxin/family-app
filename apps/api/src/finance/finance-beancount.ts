import { monthRange } from '@family/shared';

type AccountType = 'cash' | 'bank' | 'alipay' | 'wechat' | 'other' | 'credit';

const ACCOUNT_ROOTS: Record<AccountType, string> = {
  cash: 'Assets:Cash',
  bank: 'Assets:Bank',
  alipay: 'Assets:Alipay',
  wechat: 'Assets:WeChat',
  other: 'Assets:Other',
  credit: 'Liabilities:CreditCard',
};

export interface BeancountAccountInput {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: number;
  isActive: boolean;
}

export interface BeancountCategoryInput {
  id: string;
  name: string;
  kind: 'expense' | 'income';
}

export interface BeancountTransactionInput {
  id: string;
  type: 'expense' | 'income' | 'transfer' | 'adjustment';
  amount: number;
  title: string;
  merchant: string | null;
  note: string | null;
  occurredOn: string;
  actorName: string;
  externalId: string | null;
  categoryId: string | null;
  postings: { accountId: string; delta: number }[];
}

export interface BeancountLedgerInput {
  householdName: string;
  exportedOn: string;
  /** 指定月份时输出月初结转 + 当月有效流水 + 月末次日余额断言；不传则输出全量账本 */
  month?: string;
  accounts: BeancountAccountInput[];
  categories: BeancountCategoryInput[];
  transactions: BeancountTransactionInput[];
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 转为合法的 Beancount 科目名片段（首字符大写英文字母或非 ASCII 文字，去空白与特殊标点）。 */
export function sanitizeBeancountSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^\p{L}\p{N}-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!cleaned) return 'Item';
  const first = cleaned[0];
  if (first >= 'a' && first <= 'z') return first.toUpperCase() + cleaned.slice(1);
  if ((first >= '0' && first <= '9') || first === '-') return `A${cleaned}`;
  return cleaned;
}

function escapeBeanString(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function shiftDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function fixed2(value: number): string {
  const normalized = Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
  return normalized.toFixed(2);
}

/** 纯函数：将小管家账户、分类与有效流水格式化为可通过 bean-check 的 .beancount 文本。 */
export function formatBeancountLedger(input: BeancountLedgerInput): string {
  const usedNames = new Set<string>(['Equity:Opening-Balances', 'Equity:Adjustments']);
  const uniqueAccount = (prefix: string, rawName: string) => {
    const base = `${prefix}:${sanitizeBeancountSegment(rawName)}`;
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let seq = 2;
    while (usedNames.has(`${base}-${seq}`)) seq += 1;
    const candidate = `${base}-${seq}`;
    usedNames.add(candidate);
    return candidate;
  };

  const accountNames = new Map<string, string>();
  for (const account of input.accounts) {
    accountNames.set(account.id, uniqueAccount(ACCOUNT_ROOTS[account.type], account.name));
  }
  const categoryNames = new Map<string, string>();
  for (const category of input.categories) {
    const root = category.kind === 'expense' ? 'Expenses' : 'Income';
    categoryNames.set(category.id, uniqueAccount(root, category.name));
  }

  const dates = input.transactions.map((tx) => tx.occurredOn);
  if (input.month) dates.push(`${input.month}-01`);
  dates.push(input.exportedOn);
  dates.sort();
  const openDate = shiftDays(dates[0], -1);
  const carryLabel = input.month ? `${input.month} 月初结转` : '期初余额';

  const lines: string[] = [
    `; 由小管家（Family App）导出于 ${input.exportedOn}`,
    `option "title" "${escapeBeanString(input.householdName)} · 家庭账本"`,
    'option "operating_currency" "CNY"',
    '',
    `${openDate} open Equity:Opening-Balances CNY`,
    `${openDate} open Equity:Adjustments CNY`,
  ];

  for (const account of input.accounts) {
    const bean = accountNames.get(account.id)!;
    lines.push(`${openDate} open ${bean} CNY${account.isActive ? '' : ' ; 已停用'}`);
  }
  for (const category of input.categories) {
    lines.push(`${openDate} open ${categoryNames.get(category.id)!} CNY`);
  }
  lines.push('');

  const running = new Map<string, number>();
  for (const account of input.accounts) {
    const opening = roundCents(account.openingBalance);
    running.set(account.id, opening);
    if (opening !== 0) {
      const bean = accountNames.get(account.id)!;
      lines.push(`${openDate} * "${escapeBeanString(`${carryLabel} · ${account.name}`)}"`);
      lines.push(`  ${bean}  ${fixed2(opening)} CNY`);
      lines.push(`  Equity:Opening-Balances  ${fixed2(-opening)} CNY`);
      lines.push('');
    }
  }

  for (const tx of input.transactions) {
    const header = tx.merchant
      ? `${tx.occurredOn} * "${escapeBeanString(tx.merchant)}" "${escapeBeanString(tx.title)}"`
      : `${tx.occurredOn} * "${escapeBeanString(tx.title)}"`;
    lines.push(header);
    lines.push(`  tx_id: "${escapeBeanString(tx.id)}"`);
    lines.push(`  actor: "${escapeBeanString(tx.actorName)}"`);
    if (tx.externalId) lines.push(`  external_id: "${escapeBeanString(tx.externalId)}"`);
    if (tx.note) lines.push(`  note: "${escapeBeanString(tx.note)}"`);

    for (const posting of tx.postings) {
      running.set(posting.accountId, roundCents((running.get(posting.accountId) ?? 0) + posting.delta));
    }

    if (tx.type === 'transfer') {
      const sorted = [...tx.postings].sort((a, b) => a.delta - b.delta);
      for (const posting of sorted) {
        const bean = accountNames.get(posting.accountId) ?? 'Assets:Other:Unknown';
        lines.push(`  ${bean}  ${fixed2(posting.delta)} CNY`);
      }
    } else if (tx.type === 'adjustment') {
      const posting = tx.postings[0];
      if (posting) {
        const bean = accountNames.get(posting.accountId) ?? 'Assets:Other:Unknown';
        lines.push(`  ${bean}  ${fixed2(posting.delta)} CNY`);
        lines.push(`  Equity:Adjustments  ${fixed2(-posting.delta)} CNY`);
      }
    } else {
      const posting = tx.postings[0];
      const accountBean = posting ? (accountNames.get(posting.accountId) ?? 'Assets:Other:Unknown') : 'Assets:Other:Unknown';
      const delta = posting ? posting.delta : tx.type === 'expense' ? -tx.amount : tx.amount;
      const fallbackCat = tx.type === 'expense' ? 'Expenses:未分类' : 'Income:未分类';
      const catBean = (tx.categoryId ? categoryNames.get(tx.categoryId) : null) ?? fallbackCat;
      if (!usedNames.has(catBean)) {
        usedNames.add(catBean);
        lines.splice(6, 0, `${openDate} open ${catBean} CNY`);
      }
      lines.push(`  ${accountBean}  ${fixed2(delta)} CNY`);
      lines.push(`  ${catBean}  ${fixed2(-delta)} CNY`);
    }
    lines.push('');
  }

  // Beancount 的 balance 断言校验「指定日期 00:00 开始时」的余额，故放在最后交易日的次日（或月末次日）
  const balanceDate = input.month
    ? monthRange(input.month).end
    : shiftDays(dates[dates.length - 1], 1);
  if (input.accounts.length > 0) {
    lines.push('; 期末余额核对断言');
    for (const account of input.accounts) {
      const bean = accountNames.get(account.id)!;
      const finalBalance = running.get(account.id) ?? 0;
      lines.push(`${balanceDate} balance ${bean}  ${fixed2(finalBalance)} CNY`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
