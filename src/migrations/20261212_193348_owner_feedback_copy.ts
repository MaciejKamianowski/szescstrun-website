import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload: _payload, req: _req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "hero_eyebrow" varchar DEFAULT 'Lekcje gitary akustycznej';
  ALTER TABLE "site_settings" ADD COLUMN "show_home_pricing" boolean DEFAULT true;
  UPDATE "site_settings"
  SET "about_intro" = 'Nauczyciel gry na gitarze akustycznej.'
  WHERE "about_intro" IS NULL OR btrim("about_intro") = '';`)
}

export async function down({ db, payload: _payload, req: _req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "hero_eyebrow";
  ALTER TABLE "site_settings" DROP COLUMN "show_home_pricing";`)
}
