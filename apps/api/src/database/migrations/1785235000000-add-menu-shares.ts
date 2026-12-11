import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMenuShares1785235000000 implements MigrationInterface {
  name = 'AddMenuShares1785235000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "menu_share_links" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "householdId" uuid NOT NULL,
        "menuDate" date NOT NULL,
        "mealType" varchar(16),
        "title" varchar(120),
        "tokenHash" varchar(64) NOT NULL,
        "createdById" uuid NOT NULL,
        "expiresAt" timestamptz NOT NULL,
        "revokedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_menu_share_links" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_menu_share_links_meal" CHECK ("mealType" IS NULL OR "mealType" IN ('breakfast', 'lunch', 'dinner')),
        CONSTRAINT "FK_menu_share_links_household" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_menu_share_links_created_by" FOREIGN KEY ("createdById") REFERENCES "members"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_menu_share_links_token_hash" ON "menu_share_links" ("tokenHash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_menu_share_links_household_date" ON "menu_share_links" ("householdId", "menuDate")`,
    );

    await queryRunner.query(`
      CREATE TABLE "menu_share_requests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "householdId" uuid NOT NULL,
        "shareLinkId" uuid NOT NULL,
        "menuDate" date NOT NULL,
        "mealType" varchar(16) NOT NULL,
        "dishId" uuid NOT NULL,
        "guestName" varchar(40) NOT NULL,
        "clientTokenHash" varchar(64) NOT NULL,
        "note" varchar(200),
        "status" varchar(16) NOT NULL DEFAULT 'pending',
        "reviewedById" uuid,
        "reviewedAt" timestamptz,
        "adoptedMenuItemId" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_menu_share_requests" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_menu_share_requests_status" CHECK ("status" IN ('pending', 'accepted', 'rejected')),
        CONSTRAINT "CHK_menu_share_requests_meal" CHECK ("mealType" IN ('breakfast', 'lunch', 'dinner')),
        CONSTRAINT "FK_menu_share_requests_household" FOREIGN KEY ("householdId") REFERENCES "households"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_menu_share_requests_link" FOREIGN KEY ("shareLinkId") REFERENCES "menu_share_links"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_menu_share_requests_dish" FOREIGN KEY ("dishId") REFERENCES "dishes"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_menu_share_requests_reviewed_by" FOREIGN KEY ("reviewedById") REFERENCES "members"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_menu_share_requests_adopted_item" FOREIGN KEY ("adoptedMenuItemId") REFERENCES "menu_items"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_menu_share_requests_household_date" ON "menu_share_requests" ("householdId", "menuDate")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_menu_share_requests_link_created" ON "menu_share_requests" ("shareLinkId", "createdAt")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "menu_share_requests"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "menu_share_links"`);
  }
}
