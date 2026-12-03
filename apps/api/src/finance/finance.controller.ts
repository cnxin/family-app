import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  copyPreviousFinanceBudgetsBody,
  exportBeancountQuery,
  reconcileFinanceAccountBody,
  uuid,
  type CopyPreviousFinanceBudgetsBody,
  type ExportBeancountQuery,
  type ReconcileFinanceAccountBody,
} from '@family/contracts';
import { RequireCapabilities } from '../auth/capabilities';
import { CurrentUser, JwtUser } from '../auth/jwt.guard';
import { ZodBody, ZodParam, ZodQuery } from '../common/zod';
import { FinanceService } from './finance.service';
import { FinanceAccountsService } from './finance-accounts.service';
import { FinanceBeancountService } from './finance-beancount.service';
import { FinanceBudgetsService } from './finance-budgets.service';
import {
  FinanceMonthQueryDto,
  FinanceTransactionQueryDto,
  CreateFinanceAccountDto,
  UpdateFinanceAccountDto,
  CreateFinanceCategoryDto,
  UpdateFinanceCategoryDto,
  CreateFinanceTransactionDto,
  ReverseFinanceTransactionDto,
  UpsertFinanceBudgetDto,
  DeleteFinanceBudgetDto,
} from './finance.dto';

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
  summary(@Query() query: FinanceMonthQueryDto, @CurrentUser() user: JwtUser) {
    return this.budgetsService.summary(query.month, user);
  }

  @Get('accounts')
  accounts(
    @Query('includeInactive') includeInactive: string | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.listAccounts(user, includeInactive === 'true');
  }

  @Post('accounts')
  @RequireCapabilities('manage_finance')
  createAccount(@Body() dto: CreateFinanceAccountDto, @CurrentUser() user: JwtUser) {
    return this.accountsService.createAccount(dto, user);
  }

  @Patch('accounts/:id')
  @RequireCapabilities('manage_finance')
  updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateFinanceAccountDto,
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
    @Query('includeInactive') includeInactive: string | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.listCategories(user, includeInactive === 'true');
  }

  @Post('categories')
  @RequireCapabilities('manage_finance')
  createCategory(@Body() dto: CreateFinanceCategoryDto, @CurrentUser() user: JwtUser) {
    return this.accountsService.createCategory(dto, user);
  }

  @Patch('categories/:id')
  @RequireCapabilities('manage_finance')
  updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateFinanceCategoryDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.accountsService.updateCategory(id, dto, user);
  }

  @Get('transactions')
  transactions(@Query() query: FinanceTransactionQueryDto, @CurrentUser() user: JwtUser) {
    return this.service.listTransactions(query, user);
  }

  @Post('transactions')
  @RequireCapabilities('record_finance')
  createTransaction(@Body() dto: CreateFinanceTransactionDto, @CurrentUser() user: JwtUser) {
    return this.service.createTransaction(dto, user);
  }

  @Post('transactions/:id/reverse')
  @RequireCapabilities('manage_finance')
  reverseTransaction(
    @Param('id') id: string,
    @Body() dto: ReverseFinanceTransactionDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reverseTransaction(id, dto, user);
  }

  @Get('budgets')
  budgets(@Query() query: FinanceMonthQueryDto, @CurrentUser() user: JwtUser) {
    return this.budgetsService.listBudgets(query.month, user);
  }

  @Put('budgets')
  @RequireCapabilities('manage_finance')
  upsertBudget(@Body() dto: UpsertFinanceBudgetDto, @CurrentUser() user: JwtUser) {
    return this.budgetsService.upsertBudget(dto, user);
  }

  @Delete('budgets/:id')
  @RequireCapabilities('manage_finance')
  deleteBudget(
    @Param('id') id: string,
    @Query() query: DeleteFinanceBudgetDto,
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
