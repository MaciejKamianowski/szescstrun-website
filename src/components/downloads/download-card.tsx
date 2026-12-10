import Image from 'next/image'

import { FileTypeIcon } from '@/components/downloads/file-type-icon'
import { formatLabel, inferFileKind } from '@/lib/file-kind'
import { resolveRenderableMedia, toAbsolutePublicUrl, type RenderableMedia } from '@/lib/media'
import { relationId } from '@/lib/relation-id'
import { formatBytes } from '@/lib/uploads'
import type { Media } from '@/payload-types'

export type DownloadCardFile = {
  id: number | string
  title: string
  description?: string | null
  filename?: string | null
  mimeType?: string | null
  filesize?: number | null
  url?: string | null
  manualThumbnail?: Media | number | null
  generatedThumbnail?: Media | number | null
}

export type DownloadThumbnailChoice = {
  source: 'manual' | 'generated' | 'icon'
  image: RenderableMedia | null
  width?: number
  height?: number
}

export function resolveDownloadThumbnail(file: DownloadCardFile): DownloadThumbnailChoice {
  const manual = resolveRenderableMedia(file.manualThumbnail, `Miniatura: ${file.title}`)
  if (manual && relationId(file.manualThumbnail)) {
    return { source: 'manual', image: manual, ...dimensions(file.manualThumbnail) }
  }

  const generated = resolveRenderableMedia(file.generatedThumbnail, `Miniatura: ${file.title}`)
  if (generated && relationId(file.generatedThumbnail)) {
    return { source: 'generated', image: generated, ...dimensions(file.generatedThumbnail) }
  }

  return { source: 'icon', image: null }
}

function dimensions(media: Media | number | null | undefined): { width?: number; height?: number } {
  if (!media || typeof media === 'number' || !media.width || !media.height) return {}
  return { width: media.width, height: media.height }
}

export function DownloadCard({ file }: { file: DownloadCardFile }) {
  const thumbnail = resolveDownloadThumbnail(file)
  const kind = inferFileKind(file.filename, file.mimeType)
  const format = formatLabel(file.filename, file.mimeType, kind)
  const href = file.url ? toAbsolutePublicUrl(file.url) : null
  const size = typeof file.filesize === 'number' ? formatBytes(file.filesize) : null
  const ratio =
    thumbnail.width && thumbnail.height ? `${thumbnail.width} / ${thumbnail.height}` : '3 / 4'

  return (
    <li className="border border-border bg-background-secondary">
      <article className="grid gap-4 p-4 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center sm:p-5">
        <div
          className="relative w-full max-w-40 overflow-hidden border border-border bg-background"
          style={{ aspectRatio: ratio }}
        >
          {thumbnail.image ? (
            <Image
              src={thumbnail.image.src}
              alt={thumbnail.image.alt || `Miniatura: ${file.title}`}
              fill
              sizes="160px"
              className="object-contain"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-accent">
              <FileTypeIcon kind={kind} />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">{file.title}</h2>
            {file.description ? (
              <p className="mt-2 text-sm leading-relaxed text-muted">{file.description}</p>
            ) : null}
            <p className="mt-2 text-xs tracking-[0.14em] text-muted">
              {format}
              {size ? ` · ${size}` : ''}
            </p>
          </div>
          {href ? (
            <a
              href={href}
              download
              aria-label={`Pobierz plik: ${file.title}`}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-accent px-5 text-xs font-semibold uppercase tracking-wide text-background transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Pobierz
            </a>
          ) : null}
        </div>
      </article>
    </li>
  )
}
