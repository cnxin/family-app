import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRewardLimitsAndTaskProofPhoto1785235200000
  implements MigrationInterface
{
  name = 'AddRewardLimitsAndTaskProofPhoto1785235200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rewards" ADD "stock" integer`);
    await queryRunner.query(
      `ALTER TABLE "rewards" ADD "weeklyLimitPerMember" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" ADD CONSTRAINT "CHK_rewards_stock" CHECK ("stock" IS NULL OR "stock" >= 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" ADD CONSTRAINT "CHK_rewards_weekly_limit" CHECK ("weeklyLimitPerMember" IS NULL OR ("weeklyLimitPerMember" >= 1 AND "weeklyLimitPerMember" <= 100))`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" ADD "proofImageUrl" character varying(2000)`,
    );
    await queryRunner.query(
      `ALTER TABLE "task_points_approvals" ADD "proofImageUrl" character varying(2000)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "task_points_approvals" DROP COLUMN IF EXISTS "proofImageUrl"`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" DROP COLUMN IF EXISTS "proofImageUrl"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" DROP CONSTRAINT IF EXISTS "CHK_rewards_weekly_limit"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" DROP CONSTRAINT IF EXISTS "CHK_rewards_stock"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" DROP COLUMN IF EXISTS "weeklyLimitPerMember"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" DROP COLUMN IF EXISTS "stock"`,
    );
  }
}
