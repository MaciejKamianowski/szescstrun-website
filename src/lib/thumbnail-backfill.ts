import { inferFileKind, type DownloadFileKind } from '@/lib/file-kind'
import { createThumbnail, type ThumbnailResult } from '@/lib/thumbnails'

export type ThumbnailBackfillItem = {
  id: number
  title: string
  filename?: string | null
  mimeType?: string | null
  hasManual: boolean
  hasGenerated: boolean
}

export type ThumbnailBackfillPlan = 'skip-ready' | 'skip-icon' | 'generate'

export type BackfillReport = {
  dryRun: boolean
  scanned: number
  generated: number
  skipped: number
  icons: number
  errors: Array<{ id: number; title: string; message: string }>
}

const DEFAULT_BATCH = 3
const MAX_BATCH = 10

export function clampBatchSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BATCH
  return Math.min(MAX_BATCH, Math.max(1, Math.floor(value)))
}

export function parseBackfillArgs(argv: string[]): {
  dryRun: boolean
  force: boolean
  batchSize: number
  limit: number | null
} {
  let dryRun = false
  let force = false
  let batchSize = DEFAULT_BATCH
  let limit: number | null = null

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true
    else if (arg === '--force') force = true
    else if (arg.startsWith('--batch=')) batchSize = clampBatchSize(Number(arg.slice('--batch='.length)))
    else if (arg.startsWith('--limit=')) {
      const parsed = Number(arg.slice('--limit='.length))
      limit = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null
    }
  }

  return { dryRun, force, batchSize: clampBatchSize(batchSize), limit }
}

/** Manual thumbnails are never part of this decision and must not be overwritten. */
export function planThumbnailBackfill(
  item: { filename?: string | null; mimeType?: string | null; hasGenerated: boolean },
  force = false,
): ThumbnailBackfillPlan {
  const kind: DownloadFileKind = inferFileKind(item.filename, item.mimeType)
  if (kind !== 'pdf' && kind !== 'image') return 'skip-icon'
  if (item.hasGenerated && !force) return 'skip-ready'
  return 'generate'
}

export function buildGeneratedThumbnailPatch(input: {
  status: 'ready' | 'icon' | 'skipped' | 'error'
  mediaId?: number | null
  message?: string | null
}): Record<string, unknown> {
  const data: Record<string, unknown> = {
    regenerateThumbnail: false,
    thumbnailStatus: input.status,
    thumbnailError: input.message || null,
  }
  if (input.status === 'ready' && input.mediaId) data.generatedThumbnail = input.mediaId
  if (input.status === 'icon') data.generatedThumbnail = null
  return data
}

export async function runThumbnailBackfill(options: {
  dryRun: boolean
  force?: boolean
  batchSize: number
  limit?: number | null
  loadPage: (page: number, limit: number) => Promise<ThumbnailBackfillItem[]>
  loadBytes: (item: ThumbnailBackfillItem) => Promise<Uint8Array | null>
  persist: (
    item: ThumbnailBackfillItem,
    patch: Record<string, unknown>,
    file?: { bytes: Buffer; width: number; height: number },
  ) => Promise<void>
  render?: (item: ThumbnailBackfillItem, bytes: Uint8Array) => Promise<ThumbnailResult>
}): Promise<BackfillReport> {
  const report: BackfillReport = {
    dryRun: options.dryRun,
    scanned: 0,
    generated: 0,
    skipped: 0,
    icons: 0,
    errors: [],
  }
  const batchSize = clampBatchSize(options.batchSize)
  const limit = options.limit ?? null
  const render =
    options.render ??
    ((item: ThumbnailBackfillItem, bytes: Uint8Array) =>
      createThumbnail({ data: bytes, filename: item.filename, mimetype: item.mimeType }))

  let page = 1
  while (limit == null || report.scanned < limit) {
    const docs = await options.loadPage(page, batchSize)
    if (docs.length === 0) break

    for (const item of docs) {
      if (limit != null && report.scanned >= limit) return report
      report.scanned += 1
      const plan = planThumbnailBackfill(item, options.force)

      if (plan === 'skip-ready') {
        report.skipped += 1
        continue
      }
      if (plan === 'skip-icon') {
        report.icons += 1
        continue
      }

      try {
        const bytes = await options.loadBytes(item)
        if (!bytes) {
          report.errors.push({
            id: item.id,
            title: item.title,
            message: 'Nie udało się odczytać pliku.',
          })
          continue
        }

        const result = await render(item, bytes)
        if (result.status === 'error' || result.status === 'skipped') {
          report.errors.push({
            id: item.id,
            title: item.title,
            message: result.message,
          })
          if (!options.dryRun) {
            await options.persist(
              item,
              buildGeneratedThumbnailPatch({
                status: result.status,
                message: result.message,
              }),
            )
          }
          continue
        }

        if (result.status === 'icon') {
          report.icons += 1
          if (!options.dryRun) {
            await options.persist(item, buildGeneratedThumbnailPatch({ status: 'icon' }))
          }
          continue
        }

        report.generated += 1
        if (!options.dryRun) {
          await options.persist(item, buildGeneratedThumbnailPatch({ status: 'ready' }), {
            bytes: result.bytes,
            width: result.width,
            height: result.height,
          })
        }
      } catch (error) {
        report.errors.push({
          id: item.id,
          title: item.title,
          message: error instanceof Error ? error.message : 'Nie udało się przetworzyć pliku.',
        })
      }
    }

    if (docs.length < batchSize) break
    page += 1
  }

  return report
}
