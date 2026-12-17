import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRewardImageAndTaskPointsApprovals1785235100000
  implements MigrationInterface
{
  name = 'AddRewardImageAndTaskPointsApprovals1785235100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "rewards" ADD "imageUrl" character varying(2000)`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_tasks" ADD "requiresPointsApproval" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" ADD "pointsApprovalStatus" character varying(24)`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" ADD CONSTRAINT "CHK_household_task_instances_points_approval_status" CHECK ("pointsApprovalStatus" IS NULL OR "pointsApprovalStatus" IN ('pending', 'approved', 'rejected'))`,
    );
    await queryRunner.query(
      `UPDATE "household_task_instances" SET "pointsApprovalStatus" = 'approved' WHERE "pointsLedgerId" IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "task_points_approvals" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "householdId" uuid NOT NULL,
        "taskId" uuid NOT NULL,
        "instanceId" uuid NOT NULL,
        "dueDate" date NOT NULL,
        "taskTitle" character varying(120) NOT NULL,
        "rewardPoints" integer NOT NULL,
        "memberId" uuid NOT NULL,
        "completedById" uuid NOT NULL,
        "status" character varying(24) NOT NULL DEFAULT 'pending',
        "submissionIdempotencyKey" character varying(180) NOT NULL,
        "creditLedgerId" uuid,
        "handledById" uuid,
        "handledAt" TIMESTAMP WITH TIME ZONE,
        "decisionNote" character varying(500),
        "resolutionIdempotencyKey" character varying(180),
        "restoreLedgerId" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task_points_approvals" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_task_points_approvals_points" CHECK ("rewardPoints" >= 1 AND "rewardPoints" <= 10000),
        CONSTRAINT "CHK_task_points_approvals_status" CHECK ("status" IN ('pending', 'approved', 'rejected', 'cancelled', 'reversed')),
        CONSTRAINT "FK_task_points_approvals_household" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_points_approvals_member" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_task_points_approvals_completed_by" FOREIGN KEY ("completedById") REFERENCES "members"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_task_points_approvals_credit_ledger" FOREIGN KEY ("creditLedgerId") REFERENCES "points_ledger"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_task_points_approvals_handled_by" FOREIGN KEY ("handledById") REFERENCES "members"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_task_points_approvals_restore_ledger" FOREIGN KEY ("restoreLedgerId") REFERENCES "points_ledger"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_task_points_approvals_submission_key" ON "task_points_approvals" ("householdId", "submissionIdempotencyKey")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_task_points_approvals_resolution_key" ON "task_points_approvals" ("householdId", "resolutionIdempotencyKey") WHERE "resolutionIdempotencyKey" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_task_points_approvals_credit_ledger" ON "task_points_approvals" ("creditLedgerId") WHERE "creditLedgerId" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_task_points_approvals_restore_ledger" ON "task_points_approvals" ("restoreLedgerId") WHERE "restoreLedgerId" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_points_approvals_household_status" ON "task_points_approvals" ("householdId", "status", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_task_points_approvals_instance" ON "task_points_approvals" ("instanceId", "status")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "task_points_approvals"`);
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" DROP CONSTRAINT IF EXISTS "CHK_household_task_instances_points_approval_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_task_instances" DROP COLUMN IF EXISTS "pointsApprovalStatus"`,
    );
    await queryRunner.query(
      `ALTER TABLE "household_tasks" DROP COLUMN IF EXISTS "requiresPointsApproval"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rewards" DROP COLUMN IF EXISTS "imageUrl"`,
    );
  }
}
