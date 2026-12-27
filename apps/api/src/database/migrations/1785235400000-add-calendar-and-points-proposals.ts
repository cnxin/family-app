import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_PROPOSAL_TOOLS = [
  'propose_task',
  'propose_reminder',
  'propose_poll',
  'propose_menu',
  'propose_shopping_items',
  'propose_plan',
  'propose_finance_transaction',
  'propose_smart_home_command',
];
const ADDED_PROPOSAL_TOOLS = [
  'propose_calendar_event',
  'propose_reward_redemption',
];
const json = (value: unknown) => JSON.stringify(value).replace(/'/g, "''");

export class AddCalendarAndPointsProposals1785235400000
  implements MigrationInterface
{
  name = 'AddCalendarAndPointsProposals1785235400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" DROP CONSTRAINT "CHK_agent_action_proposals_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" ADD CONSTRAINT "CHK_agent_action_proposals_type" CHECK ("actionType" IN ('task', 'reminder', 'poll', 'menu', 'shopping', 'finance', 'smart_home', 'calendar', 'points'))`,
    );

    await queryRunner.query(`
      ALTER TABLE "agent_settings"
      ALTER COLUMN "proposalToolsEnabled" SET DEFAULT '${json([...PREVIOUS_PROPOSAL_TOOLS, ...ADDED_PROPOSAL_TOOLS])}'::jsonb
    `);
    for (const toolName of ADDED_PROPOSAL_TOOLS) {
      await queryRunner.query(`
        UPDATE "agent_settings"
        SET "proposalToolsEnabled" = "proposalToolsEnabled" || '${json([toolName])}'::jsonb
        WHERE "proposalToolsEnabled" @> '${json(PREVIOUS_PROPOSAL_TOOLS)}'::jsonb
          AND NOT ("proposalToolsEnabled" ? '${toolName}')
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "agent_settings"
      SET "proposalToolsEnabled" = ("proposalToolsEnabled" - 'propose_calendar_event') - 'propose_reward_redemption'
    `);
    await queryRunner.query(`
      ALTER TABLE "agent_settings"
      ALTER COLUMN "proposalToolsEnabled" SET DEFAULT '${json(PREVIOUS_PROPOSAL_TOOLS)}'::jsonb
    `);

    await queryRunner.query(
      `DELETE FROM "agent_action_proposals" WHERE "actionType" IN ('calendar', 'points')`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" DROP CONSTRAINT "CHK_agent_action_proposals_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_action_proposals" ADD CONSTRAINT "CHK_agent_action_proposals_type" CHECK ("actionType" IN ('task', 'reminder', 'poll', 'menu', 'shopping', 'finance', 'smart_home'))`,
    );
  }
}
