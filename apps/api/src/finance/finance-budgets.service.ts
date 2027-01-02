import { monthRange } from '@family/shared';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  CopyPreviousFinanceBudgetsBody,
  DeleteFinanceBudgetQuery,
  UpsertFinanceBudgetBody,
} from '@family/contracts';
import { DataSource, Repository } from 'typeorm';
import { recordActivity } from '../activities/activity-log';
import { assertCapability } from '../auth/capabilities';
import { JwtUser } from '../auth/jwt.guard';
import { FinanceBudget, FinanceCategory, FinanceTransaction, FinanceRecurring } from '../entities';
import { PluginFacadeRegistry } from '../system/plugin-facades.registry';
import { monthlyAverage } from './finance-recurring.schedule';
import { FinanceAccountsService } from './finance-accounts.service';
import { money } from './finance.helpers';
import { FinanceService } from './finance.service';

/** 预算与月度汇总：收支汇总、固定支出、预算增删查（J7.2 从 FinanceService 拆出）。 */
@Injectable()
export class FinanceBudgetsService {
  constructor(
    @InjectRepository(FinanceCategory)
    private readonly categories: Repository<FinanceCategory>,
    @InjectRepository(FinanceTransaction)
    private readonly transactions: Repository<FinanceTransaction>,
    @InjectRepository(FinanceBudget)
    private readonly budgets: Repository<FinanceBudget>,
    private readonly dataSource: DataSource,
    private readonly facades: PluginFacadeRegistry,
    private readonly accountsService: FinanceAccountsService,
    private readonly financeService: FinanceService,
  ) {}

  async summary(monthValue: string | undefined, user: JwtUser) {
    const month = (monthValue ?? (await this.financeService.today(user.householdId)).slice(0, 7));
    const { start, end } = monthRange(month);
    const [accounts, categories, budgets, spendingRows, totalsRows, fixedCosts] = await Promise.all([
      this.accountsService.listAccounts(user, true),
      this.accountsService.listCategories(user, true),
      this.budgets.find({ where: { householdId: user.householdId, month }, order: { createdAt: 'ASC' } }),
      this.transactions.query(
        `SELECT t."categoryId", COALESCE(SUM(t."amount"), 0) AS spent
         FROM "finance_transactions" t
         LEFT JOIN "finance_transactions" r ON r."reversalOfId" = t.id
         WHERE t."householdId" = $1 AND t.type = 'expense'
           AND t."occurredOn" >= $2 AND t."occurredOn" < $3 AND r.id IS NULL
           AND t."deletedAt" IS NULL AND t."supersededById" IS NULL
         GROUP BY t."categoryId"
         ORDER BY spent DESC`,
        [user.householdId, start, end],
      ) as Promise<{ categoryId: string; spent: string }[]>,
      this.transactions.query(
        `SELECT t.type, COALESCE(SUM(t."amount"), 0) AS amount
         FROM "finance_transactions" t
         LEFT JOIN "finance_transactions" r ON r."reversalOfId" = t.id
         WHERE t."householdId" = $1 AND t.type IN ('expense', 'income')
           AND t."occurredOn" >= $2 AND t."occurredOn" < $3 AND r.id IS NULL
           AND t."deletedAt" IS NULL AND t."supersededById" IS NULL
         GROUP BY t.type`,
        [user.householdId, start, end],
      ) as Promise<{ type: 'expense' | 'income'; amount: string }[]>,
      this.fixedCosts(user.householdId),
    ]);
    const income = money(totalsRows.find((row) => row.type === 'income')?.amount);
    const expense = money(totalsRows.find((row) => row.type === 'expense')?.amount);
    const spending = new Map(spendingRows.map((row) => [row.categoryId, money(row.spent)]));
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    const activeExpenseIds = new Set(
      categories.filter((category) => category.kind === 'expense' && category.isActive).map((category) => category.id),
    );
    const budgetedIds = new Set(budgets.map((budget) => budget.categoryId));
    const copyableBudgets = await this.findCopyableBudgets(user.householdId, month, activeExpenseIds, budgetedIds);
    return {
      month,
      currency: 'CNY' as const,
      income,
      expense,
      net: money(income - expense),
      totalBalance: money(accounts.reduce((sum, account) => sum + account.balance, 0)),
      accounts,
      categories,
      budgets: budgets.map((budget) => {
        const spent = spending.get(budget.categoryId) ?? 0;
        const budgetAmount = money(budget.amount);
        return {
          ...budget,
          amount: budgetAmount,
          spent,
          remaining: money(budgetAmount - spent),
          ratio: budgetAmount > 0 ? Math.round((spent / budgetAmount) * 1000) / 10 : 0,
          category: categoryMap.get(budget.categoryId) ?? budget.category,
        };
      }),
      categorySpending: spendingRows
        .filter((row) => money(row.spent) > 0)
        .map((row) => ({
          category: categoryMap.get(row.categoryId) ?? null,
          amount: money(row.spent),
        })),
      fixedCosts,
      copyableBudgets,
    };
  }

  /** 汇总页「固定支出」：在用的支出类周期账单折月均 + 资产续费月均（只能经资产门面读，J1b 规矩）。 */
  private async fixedCosts(householdId: string) {
    const [rules, assets] = await Promise.all([
      this.dataSource.getRepository(FinanceRecurring).find({
        where: { householdId, isActive: true, type: 'expense' },
        select: { id: true, amount: true, cadence: true },
      }),
      this.facades.get('assets').monthlyRecurringCost(householdId),
    ]);
    const recurring = money(rules.reduce((sum, rule) => sum + monthlyAverage(money(rule.amount), rule.cadence), 0));
    return { recurring, assets, total: money(recurring + assets) };
  }

  async listBudgets(monthValue: string | undefined, user: JwtUser) {
    const result = await this.summary(monthValue, user);
    return result.budgets;
  }

  async upsertBudget(dto: UpsertFinanceBudgetBody, user: JwtUser) {
    const category = await this.categories.findOneBy({
      id: dto.categoryId,
      householdId: user.householdId,
      kind: 'expense',
    });
    if (!category) throw new NotFoundException('支出分类不存在');
    monthRange(dto.month);
    const existing = await this.budgets.findOneBy({
      householdId: user.householdId,
      categoryId: dto.categoryId,
      month: dto.month,
    });
    if (existing && existing.version !== dto.expectedVersion) {
      throw new ConflictException('预算已更新，请刷新后重试');
    }
    if (!existing && dto.expectedVersion !== undefined) {
      throw new ConflictException('预算状态已变化，请刷新后重试');
    }
    const wasExisting = Boolean(existing);
    const saved = await this.budgets.save(existing
      ? Object.assign(existing, {
          amount: money(dto.amount).toFixed(2),
          updatedById: user.memberId,
          version: existing.version + 1,
        })
      : this.budgets.create({
          householdId: user.householdId,
          categoryId: dto.categoryId,
          month: dto.month,
          amount: money(dto.amount).toFixed(2),
          version: 1,
          updatedById: user.memberId,
        }));
    const amount = money(saved.amount);
    await recordActivity(this.dataSource.manager, user, {
      module: 'finance',
      action: wasExisting ? 'finance_budget_updated' : 'finance_budget_created',
      summary: `${user.name}将 ${dto.month}「${category.name}」预算设为 ¥${amount}`,
      targetPath: '/house/finance?view=budgets',
      metadata: { budgetId: saved.id, categoryId: category.id, month: dto.month, amount },
    });
    return { ...saved, amount, category };
  }

  async deleteBudget(id: string, dto: DeleteFinanceBudgetQuery, user: JwtUser) {
    const budget = await this.budgets.findOne({
      where: { id, householdId: user.householdId },
      relations: { category: true },
    });
    if (!budget) throw new NotFoundException('预算不存在');
    if (budget.version !== dto.expectedVersion) {
      throw new ConflictException('预算已更新，请刷新后重试');
    }
    const label = budget.category?.name ?? '分类';
    const month = budget.month;
    await this.budgets.remove(budget);
    await recordActivity(this.dataSource.manager, user, {
      module: 'finance',
      action: 'finance_budget_deleted',
      summary: `${user.name}移除了 ${month}「${label}」预算`,
      targetPath: '/house/finance?view=budgets',
      metadata: { budgetId: id, month },
    });
    return { deleted: true, id };
  }

  /** 沿用最近一个历史月份的分类预算到指定月份（只补当月还没设过的在用支出分类，已有预算不覆盖）。 */
  async copyPreviousBudgets(dto: CopyPreviousFinanceBudgetsBody, user: JwtUser) {
    assertCapability(user, 'manage_finance');
    monthRange(dto.month);
    const { sourceMonth, copied } = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `${user.householdId}:finance-budgets:${dto.month}`,
      ]);
      const latest = (await manager.query(
        `SELECT b.month
           FROM "finance_budgets" b
           JOIN "finance_categories" c ON c.id = b."categoryId"
          WHERE b."householdId" = $1 AND b.month < $2
            AND c.kind = 'expense' AND c."isActive" = true
          ORDER BY b.month DESC
          LIMIT 1`,
        [user.householdId, dto.month],
      )) as { month: string }[];
      const fromMonth = latest[0]?.month;
      if (!fromMonth) throw new BadRequestException('之前还没有设置过任何月度预算，没法沿用');

      const priorRows = (await manager.query(
        `SELECT b."categoryId", b.amount
           FROM "finance_budgets" b
           JOIN "finance_categories" c ON c.id = b."categoryId"
          WHERE b."householdId" = $1 AND b.month = $2
            AND c.kind = 'expense' AND c."isActive" = true`,
        [user.householdId, fromMonth],
      )) as { categoryId: string; amount: string }[];
      const existing = await manager.getRepository(FinanceBudget).find({
        where: { householdId: user.householdId, month: dto.month },
        select: { categoryId: true },
      });
      const existingIds = new Set(existing.map((row) => row.categoryId));
      const toCreate = priorRows.filter((row) => !existingIds.has(row.categoryId));

      if (toCreate.length > 0) {
        const repo = manager.getRepository(FinanceBudget);
        await repo.save(
          toCreate.map((row) =>
            repo.create({
              householdId: user.householdId,
              categoryId: row.categoryId,
              month: dto.month,
              amount: money(row.amount).toFixed(2),
              version: 1,
              updatedById: user.memberId,
            }),
          ),
        );
        await recordActivity(manager, user, {
          module: 'finance',
          action: 'finance_budgets_copied',
          summary: `${user.name}沿用了 ${fromMonth} 的 ${toCreate.length} 项月度预算到 ${dto.month}`,
          targetPath: '/house/finance?view=budgets',
          metadata: { month: dto.month, sourceMonth: fromMonth, copied: toCreate.length },
        });
      }
      return { sourceMonth: fromMonth, copied: toCreate.length };
    });
    const budgets = await this.listBudgets(dto.month, user);
    return { sourceMonth, copied, budgets };
  }

  private async findCopyableBudgets(
    householdId: string,
    month: string,
    activeExpenseIds: Set<string>,
    budgetedIds: Set<string>,
  ): Promise<{ sourceMonth: string; count: number } | null> {
    if (activeExpenseIds.size === 0) return null;
    const latest = (await this.budgets.query(
      `SELECT b.month
         FROM "finance_budgets" b
         JOIN "finance_categories" c ON c.id = b."categoryId"
        WHERE b."householdId" = $1 AND b.month < $2
          AND c.kind = 'expense' AND c."isActive" = true
        ORDER BY b.month DESC
        LIMIT 1`,
      [householdId, month],
    )) as { month: string }[];
    const sourceMonth = latest[0]?.month;
    if (!sourceMonth) return null;
    const prior = await this.budgets.find({
      where: { householdId, month: sourceMonth },
      select: { categoryId: true },
    });
    const count = prior.filter(
      (one) => activeExpenseIds.has(one.categoryId) && !budgetedIds.has(one.categoryId),
    ).length;
    return count > 0 ? { sourceMonth, count } : null;
  }
}
