import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, PayloadRequest } from 'payload'

import { relationId } from '@/lib/relation-id'
import { readStoredDownload } from '@/lib/read-stored-object'
import { buildGeneratedThumbnailPatch } from '@/lib/thumbnail-backfill'
import { deleteAutoThumbnailIfUnused } from '@/lib/thumbnail-media'
import { createThumbnail } from '@/lib/thumbnails'

const GENERIC_READ_ERROR =
  'Nie udało się odczytać pliku do miniatury. Plik pozostaje dostępny do pobrania.'

/**
 * Nested writes must share the request transaction, otherwise the new download
 * is not visible yet and the update returns 404. Clearing `req.file` stops
 * Payload from replacing the original upload with the thumbnail.
 */
async function withClearedFile<T>(req: PayloadRequest, run: (req: PayloadRequest) => Promise<T>): Promise<T> {
  const originalFile = req.file
  req.file = undefined
  try {
    return await run(req)
  } finally {
    req.file = originalFile
  }
}

async function rememberThumbnailFailure(req: PayloadRequest, id: number | string, message: string) {
  await withClearedFile(req, (safeReq) =>
    safeReq.payload.update({
      collection: 'downloads',
      id,
      data: buildGeneratedThumbnailPatch({ status: 'error', message }),
      overrideAccess: true,
      req: safeReq,
      context: { skipThumbnailGeneration: true, disableRevalidate: true },
    }),
  )
}

const thumbnailJobs = new Set<string>()

type LockClient = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Array<{ locked?: boolean }> }>
  release: () => void
}

async function withThumbnailLock<T>(
  req: PayloadRequest,
  id: number | string,
  task: () => Promise<T>,
): Promise<T | undefined> {
  const key = `download-thumbnail:${id}`
  if (thumbnailJobs.has(key)) return undefined
  thumbnailJobs.add(key)

  const pool = (req.payload.db as { pool?: { connect: () => Promise<LockClient> } }).pool
  let client: LockClient | null = null
  let locked = false
  try {
    if (pool) {
      client = await pool.connect()
      const result = await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [key])
      locked = Boolean(result.rows[0]?.locked)
      if (!locked) return undefined
    }
    return await task()
  } finally {
    if (client && locked) {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [key]).catch(() => undefined)
    }
    client?.release()
    thumbnailJobs.delete(key)
  }
}

export const generateDownloadThumbnail: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.skipThumbnailGeneration) return doc

  const regenerate = doc.regenerateThumbnail === true
  const uploaded = req.file?.data
  if (!uploaded && !regenerate) return doc

  const lockedResult = await withThumbnailLock(req, doc.id, () => generateLockedThumbnail({ doc, req }))
  return lockedResult ?? doc
}

async function generateLockedThumbnail({
  doc,
  req,
}: {
  doc: Parameters<CollectionAfterChangeHook>[0]['doc']
  req: PayloadRequest
}) {
  const uploaded = req.file?.data
  let createdMediaId: number | null = null

  try {
    const bytes = uploaded ? Buffer.from(uploaded) : await readStoredDownload({
      filename: typeof doc.filename === 'string' ? doc.filename : null,
      url: typeof doc.url === 'string' ? doc.url : null,
      prefix: typeof doc.prefix === 'string' ? doc.prefix : null,
      objectKey: typeof doc._objectKey === 'string' ? doc._objectKey : null,
    })

    if (!bytes) {
      await rememberThumbnailFailure(req, doc.id, GENERIC_READ_ERROR)
      return doc
    }

    const result = await createThumbnail({
      data: bytes,
      filename: typeof doc.filename === 'string' ? doc.filename : req.file?.name,
      mimetype: typeof doc.mimeType === 'string' ? doc.mimeType : req.file?.mimetype,
    })

    const previous = relationId(doc.generatedThumbnail)
    const manual = relationId(doc.manualThumbnail)

    if (result.status === 'ready') {
      const title = typeof doc.title === 'string' ? doc.title : 'plik'
      const originalFile = req.file
      let media: { id: number }
      try {
        media = await req.payload.create({
          collection: 'media',
          data: {
            alt: `Miniatura: ${title}`.replace(/\s+/g, ' ').slice(0, 180),
          },
          file: {
            data: result.bytes,
            mimetype: 'image/webp',
            name: `auto-miniatura-${doc.id}.webp`,
            size: result.bytes.length,
          },
          overrideAccess: true,
          req,
          context: { disableRevalidate: true },
        })
      } finally {
        req.file = originalFile
      }
      createdMediaId = media.id

      const updated = await withClearedFile(req, (safeReq) =>
        safeReq.payload.update({
          collection: 'downloads',
          id: doc.id,
          data: buildGeneratedThumbnailPatch({ status: 'ready', mediaId: media.id }),
          overrideAccess: true,
          req: safeReq,
          context: { skipThumbnailGeneration: true, disableRevalidate: true },
        }),
      )
      createdMediaId = null

      if (previous && previous !== media.id && previous !== manual) {
        await deleteAutoThumbnailIfUnused(req.payload, previous, Number(doc.id), req).catch((error: unknown) => {
          req.payload.logger.error({ err: error, msg: 'Nie udało się usunąć poprzedniej miniatury' })
        })
      }

      return updated
    }

    const updated = await withClearedFile(req, (safeReq) =>
      safeReq.payload.update({
        collection: 'downloads',
        id: doc.id,
        data: buildGeneratedThumbnailPatch({
          status: result.status === 'icon' ? 'icon' : result.status,
          message: result.status === 'icon' ? null : result.message,
        }),
        overrideAccess: true,
        req: safeReq,
        context: { skipThumbnailGeneration: true, disableRevalidate: true },
      }),
    )

    if (result.status === 'icon' && previous && previous !== manual) {
      await deleteAutoThumbnailIfUnused(req.payload, previous, Number(doc.id), req).catch((error: unknown) => {
        req.payload.logger.error({ err: error, msg: 'Nie udało się usunąć poprzedniej miniatury' })
      })
    }

    return updated
  } catch (error) {
    if (createdMediaId) {
      await deleteAutoThumbnailIfUnused(req.payload, createdMediaId, Number(doc.id), req).catch(() => undefined)
    }
    req.payload.logger.error({ err: error, msg: 'Miniatura materiału nie została utworzona' })
    try {
      await rememberThumbnailFailure(
        req,
        doc.id,
        'Nie udało się utworzyć miniatury. Plik pozostaje dostępny do pobrania.',
      )
    } catch (updateError) {
      req.payload.logger.error({ err: updateError, msg: 'Nie udało się zapisać statusu miniatury' })
    }
    return doc
  }
}

export const deleteGeneratedThumbnail: CollectionAfterDeleteHook = async ({ doc, req }) => {
  const generated = relationId(doc.generatedThumbnail)
  const manual = relationId(doc.manualThumbnail)
  if (!generated || generated === manual) return doc

  try {
    await req.payload.delete({
      collection: 'media',
      id: generated,
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
  } catch (error) {
    req.payload.logger.error({ err: error, msg: 'Nie udało się usunąć miniatury usuniętego materiału' })
  }

  return doc
}
