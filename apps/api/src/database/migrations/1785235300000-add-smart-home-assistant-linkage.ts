import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_PROPOSAL_TOOLS = [
  'propose_task',
  'propose_reminder',
  'propose_poll',
  'propose_menu',
  'propose_shopping_items',
  'propose_plan',
  'propose_finance_transaction',
];
const ADDED_PROPOSAL_TOOLS = ['propose_smart_home_command'];
const json = (value: unknown) => JSON.stringify(value).replace(/'/g, "''");

export class AddSmartHomeAssistantLinkage1785235300000
  implements MigrationInterface
{
  name = 'AddSmartHomeAssistantLinkage1785235300000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "smart_home_commands" DROP CONSTRAINT "CHK_smart_home_commands_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_commands" ADD CONSTRAINT "CHK_smart_home_commands_source" CHECK ("source" IN ('manual', 'link', 'assistant'))`,
    );

    await queryRunner.query(
      `ALTER TABLE "smart_home_links" ADD "actionValue" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" DROP CONSTRAINT "CHK_smart_home_links_trigger"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" ADD CONSTRAINT "CHK_smart_home_links_trigger" CHECK ("trigger" IN ('task_done', 'calendar_before', 'meal_done'))`,
    );

    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" DROP CONSTRAINT "CHK_agent_action_proposals_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" ADD CONSTRAINT "CHK_agent_action_proposals_type" CHECK ("actionType" IN ('task', 'reminder', 'poll', 'menu', 'shopping', 'finance', 'smart_home'))`,
    );

    await queryRunner.query(`
      ALTER TABLE "agent_settings"
      ALTER COLUMN "proposalToolsEnabled" SET DEFAULT '${json([...PREVIOUS_PROPOSAL_TOOLS, ...ADDED_PROPOSAL_TOOLS])}'::jsonb
    `);
    await queryRunner.query(`
      UPDATE "agent_settings"
      SET "proposalToolsEnabled" = "proposalToolsEnabled" || '${json(ADDED_PROPOSAL_TOOLS)}'::jsonb
      WHERE "proposalToolsEnabled" @> '${json(PREVIOUS_PROPOSAL_TOOLS)}'::jsonb
        AND NOT ("proposalToolsEnabled" ? 'propose_smart_home_command')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "agent_settings"
      SET "proposalToolsEnabled" = "proposalToolsEnabled" - 'propose_smart_home_command'
    `);
    await queryRunner.query(`
      ALTER TABLE "agent_settings"
      ALTER COLUMN "proposalToolsEnabled" SET DEFAULT '${json(PREVIOUS_PROPOSAL_TOOLS)}'::jsonb
    `);

    await queryRunner.query(
      `DELETE FROM "agent_action_proposals" WHERE "actionType" = 'smart_home'`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" DROP CONSTRAINT "CHK_agent_action_proposals_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" ADD CONSTRAINT "CHK_agent_action_proposals_type" CHECK ("actionType" IN ('task', 'reminder', 'poll', 'menu', 'shopping', 'finance'))`,
    );

    await queryRunner.query(
      `DELETE FROM "smart_home_links" WHERE "trigger" = 'meal_done'`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" DROP CONSTRAINT "CHK_smart_home_links_trigger"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" ADD CONSTRAINT "CHK_smart_home_links_trigger" CHECK ("trigger" IN ('task_done', 'calendar_before'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_links" DROP COLUMN IF EXISTS "actionValue"`,
    );

    await queryRunner.query(
      `UPDATE "smart_home_commands" SET "source" = 'manual' WHERE "source" = 'assistant'`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_commands" DROP CONSTRAINT "CHK_smart_home_commands_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "smart_home_commands" ADD CONSTRAINT "CHK_smart_home_commands_source" CHECK ("source" IN ('manual', 'link'))`,
    );
  }
}
