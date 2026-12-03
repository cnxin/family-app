import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 小管家云端档独立看图模型：agent_settings 新增可空列 providerVisionModel（varchar(120)）。
 * 留空时截图记账等看图功能直接复用 providerModel；填写时共用同一个 providerBaseUrl 与 providerKey 发起识图请求。
 */
export class AddAgentVisionModel1785234900000 implements MigrationInterface {
  name = 'AddAgentVisionModel1785234900000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "agent_settings" ADD "providerVisionModel" character varying(120)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "agent_settings" DROP COLUMN "providerVisionModel"`);
  }
}
