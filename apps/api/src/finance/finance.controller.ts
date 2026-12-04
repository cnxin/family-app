import { Controller, Delete, Get, Patch, Post, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  copyPreviousFinanceBudgetsBody,
  createFinanceAccountBody,
  createFinanceCategoryBody,
  createFinanceTransactionBody,
  deleteFinanceBudgetQuery,
  exportBeancountQuery,
  financeMonthQuery,
  financeTransactionQuery,
  includeInactiveQuery,
  reconcileFinanceAccountBody,
  reverseFinanceTransactionBody,
  updateFinanceAccountBody,
  updateFinanceCategoryBody,
  upsertFinanceBudgetBody,
  uuid,
  type CopyPreviousFinanceBudgetsBody,
  type CreateFinanceAccountBody,
  type CreateFinanceCategoryBody,
  type CreateFinanceTransactionBody,
  type DeleteFinanceBudgetQuery,
  type ExportBeancountQuery,
  type FinanceMonthQuery,
  type FinanceTransactionQuery,
  type IncludeInactiveQuery,
  type ReconcileFinanceAccountBody,
  type ReverseFinanceTransactionBody,
  type UpdateFinanceAccountBody,
  type UpdateFinanceCategoryBody,
  type UpsertFinanceBudgetBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { FinanceService } from './finance.service';
import { FinanceAccountsService } from './finance-accounts.service';
import { FinanceBeancountService } from './finance-beancount.service';
import { FinanceBudgetsService } from './finance-budgets.service';

@Controller('finance')
@RequireCapabilities('view_finance')
export class FinanceController {
  constructor(
    private readonly service: FinanceService,
    private readonly accountsService: FinanceAccountsService,
    private readonly budgetsService: FinanceBudgetsService,
    private readonly beancountService: FinanceBeancountService,
  ) {}

  @Get('summary')
  summary(@ZodQuery(financeMonthQuery) query: FinanceMonthQuery, @CurrentUser() user: JwtUser) {
    return this.budgetsService.summary(query.month, user);
  }

  @Get('accounts')
  accounts(
    @ZodQuery(includeInactiveQuery) query: IncludeInactiveQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.listAccounts(user, query.includeInactive === 'true');
  }

  @Post('accounts')
  @RequireCapabilities('manage_finance')
  createAccount(
    @ZodBody(createFinanceAccountBody) dto: CreateFinanceAccountBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.createAccount(dto, user);
  }

  @Patch('accounts/:id')
  @RequireCapabilities('manage_finance')
  updateAccount(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateFinanceAccountBody) dto: UpdateFinanceAccountBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.updateAccount(id, dto, user);
  }

  @Post('accounts/:id/reconcile')
  @RequireCapabilities('manage_finance')
  reconcileAccount(
    @ZodParam('id', uuid) id: string,
    @ZodBody(reconcileFinanceAccountBody) body: ReconcileFinanceAccountBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.reconcileAccount(id, body, user);
  }

  @Get('categories')
  categories(
    @ZodQuery(includeInactiveQuery) query: IncludeInactiveQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.listCategories(user, query.includeInactive === 'true');
  }

  @Post('categories')
  @RequireCapabilities('manage_finance')
  createCategory(
    @ZodBody(createFinanceCategoryBody) dto: CreateFinanceCategoryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.createCategory(dto, user);
  }

  @Patch('categories/:id')
  @RequireCapabilities('manage_finance')
  updateCategory(
    @ZodParam('id', uuid) id: string,
    @ZodBody(updateFinanceCategoryBody) dto: UpdateFinanceCategoryBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.updateCategory(id, dto, user);
  }

  @Get('transactions')
  transactions(
    @ZodQuery(financeTransactionQuery) query: FinanceTransactionQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.listTransactions(query, user);
  }

  @Post('transactions')
  @RequireCapabilities('record_finance')
  createTransaction(
    @ZodBody(createFinanceTransactionBody) dto: CreateFinanceTransactionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createTransaction(dto, user);
  }

  @Post('transactions/:id/reverse')
  @RequireCapabilities('manage_finance')
  reverseTransaction(
    @ZodParam('id', uuid) id: string,
    @ZodBody(reverseFinanceTransactionBody) dto: ReverseFinanceTransactionBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reverseTransaction(id, dto, user);
  }

  @Get('budgets')
  budgets(@ZodQuery(financeMonthQuery) query: FinanceMonthQuery, @CurrentUser() user: JwtUser) {
    return this.budgetsService.listBudgets(query.month, user);
  }

  @Put('budgets')
  @RequireCapabilities('manage_finance')
  upsertBudget(
    @ZodBody(upsertFinanceBudgetBody) dto: UpsertFinanceBudgetBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.budgetsService.upsertBudget(dto, user);
  }

  @Delete('budgets/:id')
  @RequireCapabilities('manage_finance')
  deleteBudget(
    @ZodParam('id', uuid) id: string,
    @ZodQuery(deleteFinanceBudgetQuery) query: DeleteFinanceBudgetQuery,
    @CurrentUser() user: JwtUser,
  ) {
    return this.budgetsService.deleteBudget(id, query, user);
  }

  @Post('budgets/copy-previous')
  @RequireCapabilities('manage_finance')
  copyPreviousBudgets(
    @ZodBody(copyPreviousFinanceBudgetsBody) body: CopyPreviousFinanceBudgetsBody,
    @CurrentUser() user: JwtUser,
  ) {
    return this.budgetsService.copyPreviousBudgets(body, user);
  }

  @Get('export/beancount')
  async exportBeancount(
    @ZodQuery(exportBeancountQuery) query: ExportBeancountQuery,
    @CurrentUser() user: JwtUser,
    @Res() response: Response,
  ) {
    const today = await this.service.today(user.householdId);
    const { content, fileName } = await this.beancountService.exportLedger(query.month, today, user);
    const body = Buffer.from(content, 'utf8');
    response.setHeader('Content-Type', 'text/plain; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    response.setHeader('Content-Length', String(body.length));
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.status(200).end(body);
  }
}
