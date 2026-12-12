import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'

const require = createRequire(
  pathToFileURL(path.resolve(import.meta.dirname, '../../node_modules/payload/package.json')),
)
const { drizzle } =
  require('drizzle-orm/node-postgres') as typeof import('drizzle-orm/node-postgres')

import * as content from '../../src/migrations/20261116_230635_editable_site_content'
import * as initial from '../../src/migrations/20261115_123647_initial'
import * as logos from '../../src/migrations/20261115_125220_add_site_logos'
import * as storage from '../../src/migrations/20261115_144144_add_media_r2_storage_fields'

const execFileAsync = promisify(execFile)
const root = path.resolve(import.meta.dirname, '../..')
const testDbName = `szescstrun_upgrade_spec_${process.pid}`

const previousMigrations = [
  { name: '20261115_123647_initial', up: initial.up },
  { name: '20261115_125220_add_site_logos', up: logos.up },
  { name: '20261115_144144_add_media_r2_storage_fields', up: storage.up },
  { name: '20261116_230635_editable_site_content', up: content.up },
]

async function psql(database: string, sql: string) {
  const { stdout, stderr } = await execFileAsync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'szescstrun',
      '-d',
      database,
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      sql,
    ],
    { cwd: root, timeout: 30_000 },
  )
  return `${stdout}${stderr}`
}

describe('migracja istniejącej bazy', () => {
  afterAll(async () => {
    await psql('postgres', `DROP DATABASE IF EXISTS "${testDbName}"`).catch(() => undefined)
  })

  it('zachowuje dane poprzedniej wersji i jest idempotentna', async () => {
    await psql('postgres', `DROP DATABASE IF EXISTS "${testDbName}"`)
    await psql('postgres', `CREATE DATABASE "${testDbName}"`)

    const connectionString = `postgresql://szescstrun:szescstrun@127.0.0.1:5432/${testDbName}`
    const pool = new pg.Pool({ connectionString })
    const db = drizzle(pool)
    try {
      for (const migration of previousMigrations) {
        await migration.up({ db } as never)
        await pool.query('INSERT INTO payload_migrations (name, batch) VALUES ($1, $2)', [
          migration.name,
          1,
        ])
      }
    } finally {
      await pool.end()
    }

    await psql(
      testDbName,
      `
        INSERT INTO users (name, email, hash, salt) VALUES ('Admin Test', 'admin-upgrade@example.com', 'hash', 'salt');
        INSERT INTO media (alt, url, filename, mime_type) VALUES ('Zdjęcie Jacka', '/api/media/file/jacek.webp', 'jacek.webp', 'image/webp');
        INSERT INTO posts (title, slug, _status) VALUES ('Koncert wiosenny', 'koncert-wiosenny', 'published');
        INSERT INTO downloads (title, filename, url, mime_type, active) VALUES ('Nuty testowe', 'nuty.pdf', '/api/downloads/file/nuty.pdf', 'application/pdf', true);
        INSERT INTO site_settings (site_name, teacher_name, hero_heading, updated_at, created_at)
        VALUES ('Sześć Strun', 'Jacek Krakowski', E'SZEŚĆ STRUN.\\nNIESKOŃCZONE MOŻLIWOŚCI.', now(), now());
        UPDATE site_settings SET about_intro = NULL;
        INSERT INTO pricing_plans (name, slug, price_amount)
        VALUES ('Karnet właściciela', 'karnet-wlasciciela', 18000);
        INSERT INTO site_settings_navigation (_order, _parent_id, id, label, link_type, internal_path, open_in_new_tab, active)
        VALUES (1, 1, 'nav-oferta-1', 'Oferta', 'internal', '/oferta', false, true);
        CREATE TABLE contact_rate_limits (key text PRIMARY KEY, count integer NOT NULL DEFAULT 0, reset_at timestamptz NOT NULL);
        INSERT INTO contact_rate_limits (key, count, reset_at) VALUES ('contact:203.0.113.10', 2, now() + interval '1 minute');
        `,
    )

    const env = {
      ...process.env,
      DATABASE_URL: connectionString,
      PAYLOAD_SECRET: process.env.PAYLOAD_SECRET || 'upgrade-spec-secret',
      NEXT_PUBLIC_SERVER_URL: 'http://localhost:3000',
      NODE_ENV: 'production',
      PAYLOAD_MIGRATING: 'true',
    }
    const upgraded = await execFileAsync('sh', ['./scripts/run-migrations.sh'], {
      cwd: root,
      env,
      timeout: 120_000,
    })
    expect(`${upgraded.stdout}${upgraded.stderr}`).toMatch(
      /Migrated:\s+20261210_172533_thumbnails_and_vouchers/,
    )
    expect(`${upgraded.stdout}${upgraded.stderr}`).toMatch(
      /Migrated:\s+20261212_193348_owner_feedback_copy/,
    )

    expect(await psql(testDbName, `SELECT email FROM users;`)).toContain(
      'admin-upgrade@example.com',
    )
    expect(await psql(testDbName, `SELECT filename, url FROM media;`)).toContain(
      '/api/media/file/jacek.webp',
    )
    expect(await psql(testDbName, `SELECT slug, _status FROM posts;`)).toContain('koncert-wiosenny')
    expect(await psql(testDbName, `SELECT filename, url FROM downloads;`)).toContain(
      '/api/downloads/file/nuty.pdf',
    )
    expect(await psql(testDbName, `SELECT hero_heading FROM site_settings;`)).toContain(
      'SZEŚĆ STRUN.',
    )
    expect(await psql(testDbName, `SELECT hero_eyebrow FROM site_settings;`)).toContain(
      'Lekcje gitary akustycznej',
    )
    expect(await psql(testDbName, `SELECT show_home_pricing FROM site_settings;`)).toContain('t')
    expect(await psql(testDbName, `SELECT about_intro FROM site_settings;`)).toContain(
      'Nauczyciel gry na gitarze akustycznej.',
    )
    expect(
      await psql(
        testDbName,
        `SELECT price_amount::int FROM pricing_plans WHERE slug = 'karnet-wlasciciela';`,
      ),
    ).toContain('18000')
    expect(await psql(testDbName, `SELECT count FROM contact_rate_limits;`)).toContain('2')
    expect(
      await psql(
        testDbName,
        `SELECT count(*) FROM site_settings_navigation WHERE internal_path = '/vouchery';`,
      ),
    ).toContain('1')
    expect(
      await psql(
        testDbName,
        `SELECT count(*) FROM site_settings_navigation WHERE internal_path = '/oferta';`,
      ),
    ).toContain('1')
    expect(await psql(testDbName, `SELECT to_regclass('public.vouchers');`)).toContain('vouchers')
    expect(
      await psql(testDbName, `SELECT generated_thumbnail_id IS NULL FROM downloads;`),
    ).toContain('t')

    const again = await execFileAsync('sh', ['./scripts/run-migrations.sh'], {
      cwd: root,
      env,
      timeout: 120_000,
    })
    const againOut = `${again.stdout}${again.stderr}`
    expect(againOut).toMatch(/Done\./)
    expect(againOut).not.toMatch(/Migrating: 20261210_172533_thumbnails_and_vouchers/)
    expect(againOut).not.toMatch(/Migrating: 20261212_193348_owner_feedback_copy/)
    expect(
      await psql(
        testDbName,
        `SELECT price_amount::int FROM pricing_plans WHERE slug = 'karnet-wlasciciela';`,
      ),
    ).toContain('18000')
    expect(
      await psql(
        testDbName,
        `SELECT count(*) FROM site_settings_navigation WHERE internal_path = '/vouchery';`,
      ),
    ).toContain('1')
    expect(await psql(testDbName, `SELECT count FROM contact_rate_limits;`)).toContain('2')
  }, 180_000)
})
