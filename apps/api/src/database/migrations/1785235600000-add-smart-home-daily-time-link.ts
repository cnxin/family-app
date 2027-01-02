import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSmartHomeDailyTimeLink1785235600000 implements MigrationInterface {
  name = 'AddSmartHomeDailyTimeLink1785235600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" DROP CONSTRAINT "CHK_smart_home_links_trigger"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" ADD CONSTRAINT "CHK_smart_home_links_trigger" CHECK ("trigger" IN ('task_done', 'calendar_before', 'meal_done', 'daily_time'))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "smart_home_links" WHERE "trigger" = 'daily_time'`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" DROP CONSTRAINT "CHK_smart_home_links_trigger"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" ADD CONSTRAINT "CHK_smart_home_links_trigger" CHECK ("trigger" IN ('task_done', 'calendar_before', 'meal_done'))`,
    );
  }
}
