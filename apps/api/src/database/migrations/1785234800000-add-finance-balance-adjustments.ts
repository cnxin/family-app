import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 财务余额核对与平账（Phase L）：finance_transactions.type 新增 'adjustment'。
 * - 平账流水与转账一样不使用收支分类（categoryId IS NULL），amount 为正数差额，分录 delta 带正负号修正账户余额；
 * - 月度收支汇总与预算执行只统计 expense / income，不把历史漏记的余额校准混入当月收支。
 */
export class AddFinanceBalanceAdjustments1785234800000 implements MigrationInterface {
  name = 'AddFinanceBalanceAdjustments1785234800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "finance_transactions" DROP CONSTRAINT "CHK_finance_transactions_type"`);
    await queryRunner.query(
      `ALTER TABLE "finance_transactions" ADD CONSTRAINT "CHK_finance_transactions_type" CHECK ("type" IN ('expense', 'income', 'transfer', 'reversal', 'adjustment'))`,
    );
    await queryRunner.query(`ALTER TABLE "finance_transactions" DROP CONSTRAINT "CHK_finance_transactions_category"`);
    await queryRunner.query(
      `ALTER TABLE "finance_transactions" ADD CONSTRAINT "CHK_finance_transactions_category" CHECK (("type" IN ('expense', 'income') AND "categoryId" IS NOT NULL) OR ("type" IN ('transfer', 'reversal')) OR ("type" = 'adjustment' AND "categoryId" IS NULL))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "finance_transactions" DROP CONSTRAINT "CHK_finance_transactions_category"`);
    await queryRunner.query(
      `ALTER TABLE "finance_transactions" ADD CONSTRAINT "CHK_finance_transactions_category" CHECK (("type" IN ('expense', 'income') AND "categoryId" IS NOT NULL) OR ("type" IN ('transfer', 'reversal')))`,
    );
    await queryRunner.query(`ALTER TABLE "finance_transactions" DROP CONSTRAINT "CHK_finance_transactions_type"`);
    await queryRunner.query(
      `ALTER TABLE "finance_transactions" ADD CONSTRAINT "CHK_finance_transactions_type" CHECK ("type" IN ('expense', 'income', 'transfer', 'reversal'))`,
    );
  }
}
