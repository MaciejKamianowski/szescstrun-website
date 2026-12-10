import sharp from 'sharp'

import {
  detectFileKind,
  needsGeneratedThumbnail,
  type DownloadFileKind,
} from '@/lib/file-kind'
import { pdfThumbnailWorkerPath, runIsolatedScript, withThumbnailSlot } from '@/lib/isolated-process'

/** PDFs and photos above this size stay downloadable, without an automatic thumbnail. */
export const MAX_THUMBNAIL_SOURCE_BYTES = 12 * 1024 * 1024
export const THUMBNAIL_TIMEOUT_MS = 20_000
export const THUMBNAIL_MAX_EDGE = 900
export const THUMBNAIL_MAX_PIXELS = 1_600_000
const PDF_MAX_IMAGE_PIXELS = 8_000_000

export type ThumbnailResult =
  | {
      status: 'ready'
      bytes: Buffer
      width: number
      height: number
      mimeType: 'image/webp'
      kind: DownloadFileKind
    }
  | { status: 'icon'; kind: DownloadFileKind }
  | { status: 'skipped'; kind: DownloadFileKind; message: string }
  | { status: 'error'; kind: DownloadFileKind; message: string }

const GENERIC_THUMBNAIL_ERROR =
  'Nie udało się utworzyć miniatury. Plik pozostaje dostępny do pobrania.'

function thumbnailMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : ''
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned.length > 180 || /[/\\]|password|secret|token|key/i.test(cleaned)) {
    return GENERIC_THUMBNAIL_ERROR
  }
  return cleaned
}

const PASSWORD_MESSAGE =
  'PDF jest zabezpieczony hasłem. Miniatura nie została utworzona. Plik pozostaje dostępny do pobrania.'
const TIMEOUT_MESSAGE = 'Przekroczono czas generowania miniatury.'

async function renderPdfPage(source: Buffer): Promise<Buffer> {
  const result = await runIsolatedScript({
    scriptPath: pdfThumbnailWorkerPath(),
    input: source,
    timeoutMs: THUMBNAIL_TIMEOUT_MS,
    maxOldSpaceMb: 256,
    env: {
      PDF_THUMB_MAX_EDGE: String(THUMBNAIL_MAX_EDGE),
      PDF_THUMB_MAX_PIXELS: String(THUMBNAIL_MAX_PIXELS),
      PDF_THUMB_MAX_IMAGE_PIXELS: String(PDF_MAX_IMAGE_PIXELS),
    },
  })

  if (result.signal === 'SIGKILL' || result.signal === 'SIGTERM') {
    throw new Error(TIMEOUT_MESSAGE)
  }
  if (result.code === 2) throw new Error(PASSWORD_MESSAGE)
  if (result.code === 3) {
    throw new Error(result.stderr.trim() || 'Strona PDF jest zbyt duża, aby utworzyć miniaturę.')
  }
  if (result.code !== 0 || !isWebp(result.stdout)) {
    throw new Error(result.stderr.trim() || GENERIC_THUMBNAIL_ERROR)
  }
  return result.stdout
}

async function toWebp(input: Buffer): Promise<{ bytes: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(input, {
    limitInputPixels: 24_000_000,
    sequentialRead: true,
    animated: false,
    pages: 1,
    failOn: 'error',
  })
    .rotate()
    .resize({
      width: THUMBNAIL_MAX_EDGE,
      height: THUMBNAIL_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 76, effort: 3 })
    .toBuffer({ resolveWithObject: true })

  if (!info.width || !info.height || data.length === 0) {
    throw new Error('Miniatura jest pusta.')
  }
  return { bytes: data, width: info.width, height: info.height }
}

function isWebp(bytes: Buffer): boolean {
  return bytes.length > 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
}

/**
 * Builds a WebP thumbnail or reports that an icon should be used.
 * Never throws. Does not modify `data`.
 */
export async function createThumbnail(input: {
  data: Uint8Array
  filename?: string | null
  mimetype?: string | null
  maxSourceBytes?: number
}): Promise<ThumbnailResult> {
  const kind = detectFileKind(input.data, input.filename, input.mimetype)
  const limit = input.maxSourceBytes ?? MAX_THUMBNAIL_SOURCE_BYTES

  if (!needsGeneratedThumbnail(kind)) {
    return { status: 'icon', kind }
  }

  if (!input.data.byteLength) {
    return { status: 'error', kind, message: 'Plik jest pusty.' }
  }

  if (input.data.byteLength > limit) {
    return {
      status: 'skipped',
      kind,
      message:
        'Plik jest zbyt duży, aby automatycznie utworzyć miniaturę. Możesz dodać własną miniaturę. Plik pozostaje dostępny do pobrania.',
    }
  }

  const source = Buffer.from(input.data)

  try {
    const webp = await withThumbnailSlot(async () => {
      const bitmap = kind === 'pdf' ? await renderPdfPage(source) : source
      return toWebp(bitmap)
    })
    if (!isWebp(webp.bytes)) {
      return { status: 'error', kind, message: GENERIC_THUMBNAIL_ERROR }
    }
    return { status: 'ready', kind, mimeType: 'image/webp', ...webp }
  } catch (error) {
    return { status: 'error', kind, message: thumbnailMessage(error) }
  }
}
