import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload: _payload, req: _req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_downloads_thumbnail_status" AS ENUM('pending', 'ready', 'icon', 'skipped', 'error');
  CREATE TYPE "public"."enum_vouchers_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__vouchers_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "vouchers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"slug" varchar,
  	"description" varchar,
  	"image_id" integer,
  	"price" numeric,
  	"lesson_count" numeric,
  	"lesson_duration_minutes" numeric,
  	"validity_description" varchar,
  	"terms" varchar,
  	"contact_button_label" varchar DEFAULT 'Zapytaj o voucher',
  	"show_on_homepage" boolean DEFAULT false,
  	"sort_order" numeric DEFAULT 0,
  	"is_active" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_vouchers_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_vouchers_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_slug" varchar,
  	"version_description" varchar,
  	"version_image_id" integer,
  	"version_price" numeric,
  	"version_lesson_count" numeric,
  	"version_lesson_duration_minutes" numeric,
  	"version_validity_description" varchar,
  	"version_terms" varchar,
  	"version_contact_button_label" varchar DEFAULT 'Zapytaj o voucher',
  	"version_show_on_homepage" boolean DEFAULT false,
  	"version_sort_order" numeric DEFAULT 0,
  	"version_is_active" boolean DEFAULT true,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__vouchers_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean,
  	"autosave" boolean
  );
  
  ALTER TABLE "site_settings" ALTER COLUMN "hero_heading" SET DEFAULT 'Sześć Strun.
  Nieskończone możliwości.';
  ALTER TABLE "downloads" ADD COLUMN "manual_thumbnail_id" integer;
  ALTER TABLE "downloads" ADD COLUMN "generated_thumbnail_id" integer;
  ALTER TABLE "downloads" ADD COLUMN "regenerate_thumbnail" boolean DEFAULT false;
  ALTER TABLE "downloads" ADD COLUMN "thumbnail_status" "enum_downloads_thumbnail_status" DEFAULT 'pending';
  ALTER TABLE "downloads" ADD COLUMN "thumbnail_error" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "vouchers_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "show_vouchers_section" boolean DEFAULT true;
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_eyebrow" varchar DEFAULT 'Vouchery';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_title" varchar DEFAULT 'Podaruj muzykę bliskiej osobie';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_subtitle" varchar DEFAULT 'Voucher na lekcje gry na gitarze';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_description" varchar DEFAULT 'Szukasz wyjątkowego prezentu? Podaruj voucher na lekcje gry na gitarze. To doskonały pomysł na urodziny, święta lub inną wyjątkową okazję.';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_image_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_button_label" varchar DEFAULT 'Zobacz vouchery';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_empty_message" varchar DEFAULT 'W tej chwili nie ma dostępnych voucherów prezentowych. Napisz, jeśli szukasz prezentu na lekcje gitary.';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_seo_title" varchar DEFAULT 'Vouchery prezentowe na lekcje gitary | Sześć Strun';
  ALTER TABLE "site_settings" ADD COLUMN "vouchers_seo_description" varchar DEFAULT 'Podaruj voucher na lekcje gry na gitarze akustycznej w Sześciu Strunach. Sprawdź dostępne vouchery i zapytaj o prezent.';
  ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_vouchers_v" ADD CONSTRAINT "_vouchers_v_parent_id_vouchers_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."vouchers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_vouchers_v" ADD CONSTRAINT "_vouchers_v_version_image_id_media_id_fk" FOREIGN KEY ("version_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "vouchers_slug_idx" ON "vouchers" USING btree ("slug");
  CREATE INDEX "vouchers_image_idx" ON "vouchers" USING btree ("image_id");
  CREATE INDEX "vouchers_updated_at_idx" ON "vouchers" USING btree ("updated_at");
  CREATE INDEX "vouchers_created_at_idx" ON "vouchers" USING btree ("created_at");
  CREATE INDEX "vouchers__status_idx" ON "vouchers" USING btree ("_status");
  CREATE INDEX "_vouchers_v_parent_idx" ON "_vouchers_v" USING btree ("parent_id");
  CREATE INDEX "_vouchers_v_version_version_slug_idx" ON "_vouchers_v" USING btree ("version_slug");
  CREATE INDEX "_vouchers_v_version_version_image_idx" ON "_vouchers_v" USING btree ("version_image_id");
  CREATE INDEX "_vouchers_v_version_version_updated_at_idx" ON "_vouchers_v" USING btree ("version_updated_at");
  CREATE INDEX "_vouchers_v_version_version_created_at_idx" ON "_vouchers_v" USING btree ("version_created_at");
  CREATE INDEX "_vouchers_v_version_version__status_idx" ON "_vouchers_v" USING btree ("version__status");
  CREATE INDEX "_vouchers_v_created_at_idx" ON "_vouchers_v" USING btree ("created_at");
  CREATE INDEX "_vouchers_v_updated_at_idx" ON "_vouchers_v" USING btree ("updated_at");
  CREATE INDEX "_vouchers_v_latest_idx" ON "_vouchers_v" USING btree ("latest");
  CREATE INDEX "_vouchers_v_autosave_idx" ON "_vouchers_v" USING btree ("autosave");
  ALTER TABLE "downloads" ADD CONSTRAINT "downloads_manual_thumbnail_id_media_id_fk" FOREIGN KEY ("manual_thumbnail_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "downloads" ADD CONSTRAINT "downloads_generated_thumbnail_id_media_id_fk" FOREIGN KEY ("generated_thumbnail_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_vouchers_fk" FOREIGN KEY ("vouchers_id") REFERENCES "public"."vouchers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_vouchers_image_id_media_id_fk" FOREIGN KEY ("vouchers_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "downloads_manual_thumbnail_idx" ON "downloads" USING btree ("manual_thumbnail_id");
  CREATE INDEX "downloads_generated_thumbnail_idx" ON "downloads" USING btree ("generated_thumbnail_id");
  CREATE INDEX "payload_locked_documents_rels_vouchers_id_idx" ON "payload_locked_documents_rels" USING btree ("vouchers_id");
  CREATE INDEX "site_settings_vouchers_image_idx" ON "site_settings" USING btree ("vouchers_image_id");

  INSERT INTO "site_settings_navigation" ("_order", "_parent_id", "id", "label", "link_type", "internal_path", "open_in_new_tab", "active")
  SELECT
    COALESCE((SELECT MAX(n."_order") FROM "site_settings_navigation" n WHERE n."_parent_id" = s."id"), 0) + 1,
    s."id",
    'nav-vouchery-' || s."id"::text,
    'Vouchery prezentowe',
    'internal',
    '/vouchery',
    false,
    true
  FROM "site_settings" s
  WHERE NOT EXISTS (
    SELECT 1 FROM "site_settings_navigation" n
    WHERE n."_parent_id" = s."id" AND n."internal_path" = '/vouchery'
  );`)
}

export async function down({ db, payload: _payload, req: _req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "vouchers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_vouchers_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "vouchers" CASCADE;
  DROP TABLE "_vouchers_v" CASCADE;
  ALTER TABLE "downloads" DROP CONSTRAINT "downloads_manual_thumbnail_id_media_id_fk";
  
  ALTER TABLE "downloads" DROP CONSTRAINT "downloads_generated_thumbnail_id_media_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_vouchers_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_vouchers_image_id_media_id_fk";
  
  DROP INDEX "downloads_manual_thumbnail_idx";
  DROP INDEX "downloads_generated_thumbnail_idx";
  DROP INDEX "payload_locked_documents_rels_vouchers_id_idx";
  DROP INDEX "site_settings_vouchers_image_idx";
  ALTER TABLE "site_settings" ALTER COLUMN "hero_heading" SET DEFAULT 'SZEŚĆ STRUN.
  NIESKOŃCZONE MOŻLIWOŚCI.';
  ALTER TABLE "downloads" DROP COLUMN "manual_thumbnail_id";
  ALTER TABLE "downloads" DROP COLUMN "generated_thumbnail_id";
  ALTER TABLE "downloads" DROP COLUMN "regenerate_thumbnail";
  ALTER TABLE "downloads" DROP COLUMN "thumbnail_status";
  ALTER TABLE "downloads" DROP COLUMN "thumbnail_error";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "vouchers_id";
  ALTER TABLE "site_settings" DROP COLUMN "show_vouchers_section";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_eyebrow";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_title";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_subtitle";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_description";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_image_id";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_button_label";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_empty_message";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_seo_title";
  ALTER TABLE "site_settings" DROP COLUMN "vouchers_seo_description";
  DELETE FROM "site_settings_navigation" WHERE "id" LIKE 'nav-vouchery-%';
  DROP TYPE "public"."enum_downloads_thumbnail_status";
  DROP TYPE "public"."enum_vouchers_status";
  DROP TYPE "public"."enum__vouchers_v_version_status";`)
}
