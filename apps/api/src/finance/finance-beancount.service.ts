import { monthRange } from '@family/shared';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtUser } from '../auth/jwt.guard';
import {
  FinanceAccount,
  FinanceCategory,
  FinanceTransaction,
  Household,
} from '../entities';
import {
  formatBeancountLedger,
  type BeancountTransactionInput,
} from './finance-beancount';
import { money } from './finance.helpers';

export { formatBeancountLedger, sanitizeBeancountSegment } from './finance-beancount';

@Injectable()
export class FinanceBeancountService {
  constructor(private readonly dataSource: DataSource) {}

  async exportLedger(month: string | undefined, exportedOn: string, user: JwtUser) {
    const range = month ? monthRange(month) : null;
    const [household, accounts, categories, priorSums, txRows] = await Promise.all([
      this.dataSource.getRepository(Household).findOneByOrFail({ id: user.householdId }),
      this.dataSource.getRepository(FinanceAccount).find({
        where: { householdId: user.householdId },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      this.dataSource.getRepository(FinanceCategory).find({
        where: { householdId: user.householdId },
        order: { kind: 'ASC', sortOrder: 'ASC', name: 'ASC' },
      }),
      range
        ? (this.dataSource.query(
            `SELECT p."accountId", COALESCE(SUM(p.delta), 0) AS sum
               FROM "finance_postings" p
               JOIN "finance_transactions" t ON t.id = p."transactionId"
              WHERE p."householdId" = $1 AND t."occurredOn" < $2
                AND t.type <> 'reversal'
                AND t."deletedAt" IS NULL AND t."supersededById" IS NULL
                AND NOT EXISTS (SELECT 1 FROM "finance_transactions" r WHERE r."reversalOfId" = t.id)
              GROUP BY p."accountId"`,
            [user.householdId, range.start],
          ) as Promise<{ accountId: string; sum: string }[]>)
        : Promise.resolve([] as { accountId: string; sum: string }[]),
      this.loadEffectiveTransactions(user.householdId, range),
    ]);

    const priorByAccount = new Map(priorSums.map((row) => [row.accountId, money(row.sum)]));
    const content = formatBeancountLedger({
      householdName: household.name,
      exportedOn,
      month,
      accounts: accounts.map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        openingBalance: money(money(account.openingBalance) + (priorByAccount.get(account.id) ?? 0)),
        isActive: account.isActive,
      })),
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        kind: category.kind,
      })),
      transactions: txRows.map((tx) => ({
        id: tx.id,
        type: tx.type as BeancountTransactionInput['type'],
        amount: money(tx.amount),
        title: tx.title,
        merchant: tx.merchant ?? null,
        note: tx.note ?? null,
        occurredOn: tx.occurredOn,
        actorName: tx.actorName,
        externalId: tx.externalId ?? null,
        categoryId: tx.categoryId ?? null,
        postings: [...tx.postings]
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || Number(a.delta) - Number(b.delta))
          .map((p) => ({ accountId: p.accountId, delta: money(p.delta) })),
      })),
    });

    const fileName = month ? `family-ledger-${month}.beancount` : `family-ledger-${exportedOn}.beancount`;
    return { content, fileName };
  }

  private loadEffectiveTransactions(
    householdId: string,
    range: { start: string; end: string } | null,
  ) {
    const builder = this.dataSource
      .getRepository(FinanceTransaction)
      .createQueryBuilder('transaction')
      .leftJoinAndSelect('transaction.postings', 'posting')
      .where('transaction.householdId = :householdId', { householdId })
      .andWhere("transaction.type <> 'reversal'")
      .andWhere('transaction.deletedAt IS NULL AND transaction.supersededById IS NULL')
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM finance_transactions r WHERE r."reversalOfId" = transaction.id)',
      )
      .orderBy('transaction.occurredOn', 'ASC')
      .addOrderBy('transaction.createdAt', 'ASC')
      .addOrderBy('transaction.id', 'ASC');
    if (range) {
      builder.andWhere('transaction.occurredOn >= :start AND transaction.occurredOn < :end', range);
    }
    return builder.getMany();
  }
}
