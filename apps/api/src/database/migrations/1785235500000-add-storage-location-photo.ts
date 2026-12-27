import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStorageLocationPhoto1785235500000 implements MigrationInterface {
  name = 'AddStorageLocationPhoto1785235500000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "storage_locations" ADD "imageUrl" character varying(2000)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "storage_locations" DROP COLUMN IF EXISTS "imageUrl"`,
    );
  }
}
