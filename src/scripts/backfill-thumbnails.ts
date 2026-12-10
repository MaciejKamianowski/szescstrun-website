/**
 * One-off, idempotent thumbnail backfill.
 *
 * Does not run during build, start, or deploy.
 *
 *   pnpm thumbnails:backfill -- --dry-run
 *   pnpm thumbnails:backfill -- --batch=3
 *   pnpm thumbnails:backfill -- --force --limit=10
 *
 * --dry-run renders thumbnails in memory and prints the report, without writing
 * to the database or Cloudflare R2. Manual thumbnails are never replaced.
 */
import 'dotenv/config'
import { getPayload, type Payload } from 'payload'

import config from '../payload.config'
import { relationId } from '../lib/relation-id'
import { readStoredDownload } from '../lib/read-stored-object'
import { deleteAutoThumbnailIfUnused } from '../lib/thumbnail-media'
import {
  parseBackfillArgs,
  runThumbnailBackfill,
  type ThumbnailBackfillItem,
} from '../lib/thumbnail-backfill'

function toItem(doc: {
  id: number
  title?: string | null
  filename?: string | null
  mimeType?: string | null
  url?: string | null
  prefix?: string | null
  _objectKey?: string | null
  manualThumbnail?: unknown
  generatedThumbnail?: unknown
}): ThumbnailBackfillItem & {
  url?: string | null
  prefix?: string | null
  objectKey?: string | null
  previousGeneratedId: number | null
} {
  return {
    id: doc.id,
    title: doc.title || doc.filename || `Plik ${doc.id}`,
    filename: doc.filename,
    mimeType: doc.mimeType,
    url: doc.url,
    prefix: doc.prefix,
    objectKey: doc._objectKey,
    hasManual: relationId(doc.manualThumbnail) != null,
    hasGenerated: relationId(doc.generatedThumbnail) != null,
    previousGeneratedId: relationId(doc.generatedThumbnail),
  }
}

async function persist(
  payload: Payload,
  item: ReturnType<typeof toItem>,
  patch: Record<string, unknown>,
  file?: { bytes: Buffer; width: number; height: number },
) {
  const data = { ...patch }
  delete data.manualThumbnail

  let createdMediaId: number | null = null
  if (file) {
    const media = await payload.create({
      collection: 'media',
      data: {
        alt: `Miniatura: ${item.title}`.replace(/\s+/g, ' ').slice(0, 180),
      },
      file: {
        data: file.bytes,
        mimetype: 'image/webp',
        name: `auto-miniatura-${item.id}.webp`,
        size: file.bytes.length,
      },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
    createdMediaId = media.id
    data.generatedThumbnail = media.id
  }

  try {
    await payload.update({
      collection: 'downloads',
      id: item.id,
      data,
      overrideAccess: true,
      context: { skipThumbnailGeneration: true, disableRevalidate: true },
    })
  } catch (error) {
    if (createdMediaId) {
      await deleteAutoThumbnailIfUnused(payload, createdMediaId, item.id).catch(() => undefined)
    }
    throw error
  }

  if (file && item.previousGeneratedId && item.previousGeneratedId !== createdMediaId) {
    await deleteAutoThumbnailIfUnused(payload, item.previousGeneratedId, item.id).catch((error: unknown) => {
      payload.logger.error({ err: error, msg: 'Nie udało się usunąć poprzedniej miniatury podczas backfill' })
    })
  }
}

async function main() {
  const args = parseBackfillArgs(process.argv.slice(2))
  const payload = await getPayload({ config })
  const byId = new Map<number, ReturnType<typeof toItem>>()

  const report = await runThumbnailBackfill({
    dryRun: args.dryRun,
    force: args.force,
    batchSize: args.batchSize,
    limit: args.limit,
    loadPage: async (page, limit) => {
      const result = await payload.find({
        collection: 'downloads',
        depth: 0,
        page,
        limit,
        sort: 'id',
        overrideAccess: true,
      })
      const items = result.docs.map((doc) => toItem(doc))
      for (const item of items) byId.set(item.id, item)
      return items
    },
    loadBytes: async (item) => {
      const doc = byId.get(item.id)
      if (!doc) return null
      return readStoredDownload(doc)
    },
    persist: async (item, patch, file) => {
      const doc = byId.get(item.id)
      if (!doc) throw new Error(`Brak pliku ${item.id}`)
      await persist(payload, doc, patch, file)
    },
  })

  const mode = report.dryRun ? 'podgląd (dry-run, bez zapisu)' : 'zapis'
  console.log(`Backfill miniatur — ${mode}`)
  console.log(`Przejrzane: ${report.scanned}`)
  console.log(`Wygenerowane: ${report.generated}`)
  console.log(`Pominięte, bo miniatura już jest: ${report.skipped}`)
  console.log(`Ikona zamiast miniatury: ${report.icons}`)
  console.log(`Błędy: ${report.errors.length}`)
  for (const error of report.errors) {
    console.log(`- #${error.id} ${error.title}: ${error.message}`)
  }

  if (report.errors.length > 0) process.exitCode = 1
}

const isDirect = process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/'))
if (isDirect || process.argv[1]?.includes('backfill-thumbnails')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Backfill miniatur nie powiódł się.')
    process.exit(1)
  })
}
