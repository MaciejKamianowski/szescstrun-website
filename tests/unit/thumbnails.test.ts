import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { runIsolatedScript } from '../../src/lib/isolated-process'

import { detectFileKind } from '../../src/lib/file-kind'
import {
  buildGeneratedThumbnailPatch,
  parseBackfillArgs,
  planThumbnailBackfill,
  runThumbnailBackfill,
  type ThumbnailBackfillItem,
} from '../../src/lib/thumbnail-backfill'
import { createThumbnail } from '../../src/lib/thumbnails'
import { resolveDownloadThumbnail, type DownloadCardFile } from '../../src/components/downloads/download-card'

function minimalPdf(): Buffer {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R >>\nendobj\n',
    '4 0 obj\n<< /Length 22 >>\nstream\n20 20 m 280 380 l S\nendstream\nendobj\n',
  ]
  let body = '%PDF-1.4\n'
  const offsets = [0]
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body))
    body += object
  }
  const xrefStart = Buffer.byteLength(body)
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index < offsets.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(body + xref + trailer)
}

describe('rodzaj pliku', () => {
  it('rozpoznaje PDF, obraz, audio, Guitar Pro i odrzuca uszkodzone bajty', () => {
    expect(detectFileKind(Buffer.from('%PDF-1.7\n'), 'notatki.txt', 'text/plain')).toBe('pdf')
    expect(detectFileKind(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'plik.bin', 'application/octet-stream')).toBe(
      'image',
    )
    expect(detectFileKind(Buffer.from('ID3....'), 'nagranie.bin', 'application/octet-stream')).toBe('audio')
    expect(detectFileKind(Buffer.from('FICHIER GUITAR PRO v5.10'), 'utwor.bin', 'application/octet-stream')).toBe(
      'guitar-pro',
    )
    expect(detectFileKind(Buffer.from('to nie jest plik'), 'cwiczenia.pdf', 'application/pdf')).toBe('other')
  })
})

describe('miniatury', () => {
  it('tworzy WebP z obrazu i nie zmienia oryginalnych bajtów', async () => {
    const source = await sharp({
      create: { width: 40, height: 20, channels: 3, background: { r: 180, g: 20, b: 20 } },
    })
      .png()
      .toBuffer()
    const before = Buffer.from(source)

    const result = await createThumbnail({ data: source, filename: 'akord.png', mimetype: 'image/png' })

    expect(source.equals(before)).toBe(true)
    expect(result.status).toBe('ready')
    if (result.status === 'ready') {
      expect(result.mimeType).toBe('image/webp')
      expect(result.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(result.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
      expect(result.width).toBeLessThanOrEqual(40)
      expect(result.height).toBeLessThanOrEqual(20)
    }
  })

  it('renderuje pierwszą stronę PDF jako WebP', async () => {
    const result = await createThumbnail({
      data: minimalPdf(),
      filename: 'nuty.pdf',
      mimetype: 'application/pdf',
    })

    expect(result.status).toBe('ready')
    if (result.status === 'ready') {
      expect(result.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
      expect(result.width).toBeGreaterThan(0)
      expect(result.height).toBeGreaterThan(0)
    }
  }, 30_000)

  it('dla audio i Guitar Pro zostawia ikonę, a uszkodzony PDF nie przerywa obsługi', async () => {
    const audio = await createThumbnail({
      data: Buffer.from('ID3nagranie'),
      filename: 'lekcja.mp3',
      mimetype: 'audio/mpeg',
    })
    const guitarPro = await createThumbnail({
      data: Buffer.from('FICHIER GUITAR PRO v4.06'),
      filename: 'etiuda.gp4',
      mimetype: 'application/octet-stream',
    })
    const broken = await createThumbnail({
      data: Buffer.from('%PDF-1.4\nto nie jest dokument'),
      filename: 'uszkodzony.pdf',
      mimetype: 'application/pdf',
    })

    expect(audio).toMatchObject({ status: 'icon', kind: 'audio' })
    expect(guitarPro).toMatchObject({ status: 'icon', kind: 'guitar-pro' })
    expect(broken.status).toBe('error')
  })

  it('zabija proces PDF po przekroczeniu czasu', async () => {
    const started = Date.now()
    const result = await runIsolatedScript({
      scriptPath: path.resolve(import.meta.dirname, '../fixtures/sleep-forever.mjs'),
      input: Buffer.from('pdf'),
      timeoutMs: 400,
    })

    expect(result.signal).toBe('SIGKILL')
    expect(Date.now() - started).toBeLessThan(3_000)
  })

  it('pomija zbyt duży plik zanim zacznie renderowanie', async () => {
    const result = await createThumbnail({
      data: minimalPdf(),
      filename: 'duzy.pdf',
      mimetype: 'application/pdf',
      maxSourceBytes: 10,
    })

    expect(result.status).toBe('skipped')
  })

  it('własna miniatura ma pierwszeństwo przed automatyczną', () => {
    const file: DownloadCardFile = {
      id: 1,
      title: 'Ćwiczenie',
      manualThumbnail: { id: 7, url: '/api/media/file/wlasna.webp', alt: 'Własna', width: 80, height: 40 } as never,
      generatedThumbnail: {
        id: 8,
        url: '/api/media/file/auto.webp',
        alt: 'Auto',
        width: 90,
        height: 50,
      } as never,
    }

    expect(resolveDownloadThumbnail(file)).toMatchObject({
      source: 'manual',
      image: { src: '/api/media/file/wlasna.webp', alt: 'Własna' },
    })

    expect(resolveDownloadThumbnail({ ...file, manualThumbnail: null }).source).toBe('generated')
    expect(resolveDownloadThumbnail({ ...file, manualThumbnail: null, generatedThumbnail: null }).source).toBe(
      'icon',
    )
  })
})

describe('backfill miniatur', () => {
  const pdf: ThumbnailBackfillItem = {
    id: 1,
    title: 'Nuty',
    filename: 'nuty.pdf',
    mimeType: 'application/pdf',
    hasManual: true,
    hasGenerated: false,
  }

  it('pomija gotowe miniatury, zachowuje plan dla ręcznych i da się go powtórzyć', async () => {
    const saved: number[] = []
    const first = await runThumbnailBackfill({
      dryRun: false,
      batchSize: 1,
      loadPage: async (page) => (page === 1 ? [pdf, { ...pdf, id: 2, hasGenerated: true }] : []),
      loadBytes: async () => Buffer.from('obraz'),
      render: async () => ({
        status: 'ready',
        kind: 'pdf',
        mimeType: 'image/webp',
        bytes: Buffer.from('RIFF'),
        width: 10,
        height: 10,
      }),
      persist: async (item, patch, file) => {
        expect(patch).not.toHaveProperty('manualThumbnail')
        expect(file?.bytes.length).toBeGreaterThan(0)
        saved.push(item.id)
      },
    })

    expect(first.generated).toBe(1)
    expect(first.skipped).toBe(1)
    expect(saved).toEqual([1])

    const second = await runThumbnailBackfill({
      dryRun: false,
      batchSize: 2,
      loadPage: async (page) => (page === 1 ? [{ ...pdf, hasGenerated: true }] : []),
      loadBytes: async () => {
        throw new Error('nie powinno czytać pliku')
      },
      persist: async () => {
        throw new Error('nie powinno zapisywać')
      },
    })
    expect(second.skipped).toBe(1)
    expect(second.generated).toBe(0)
  })

  it('dry-run nie zapisuje, a błąd pliku trafia do raportu', async () => {
    let writes = 0
    const report = await runThumbnailBackfill({
      dryRun: true,
      batchSize: 5,
      loadPage: async (page) =>
        page === 1
          ? [
              pdf,
              { id: 3, title: 'Nagranie', filename: 'a.mp3', mimeType: 'audio/mpeg', hasManual: false, hasGenerated: false },
            ]
          : [],
      loadBytes: async (item) => (item.id === 3 ? Buffer.from('x') : null),
      persist: async () => {
        writes += 1
      },
    })

    expect(writes).toBe(0)
    expect(report.dryRun).toBe(true)
    expect(report.icons).toBe(1)
    expect(report.errors.map((error) => error.id)).toEqual([1])
  })

  it('parsuje argumenty i nie nadpisuje ręcznej miniatury w patchu', () => {
    expect(parseBackfillArgs(['--dry-run', '--batch=99', '--limit=4', '--force'])).toEqual({
      dryRun: true,
      force: true,
      batchSize: 10,
      limit: 4,
    })
    expect(planThumbnailBackfill({ filename: 'a.wav', hasGenerated: false })).toBe('skip-icon')
    expect(planThumbnailBackfill({ filename: 'a.pdf', hasGenerated: false })).toBe('generate')
    const patch = buildGeneratedThumbnailPatch({ status: 'ready', mediaId: 12 })
    expect(patch).not.toHaveProperty('manualThumbnail')
    expect(patch.generatedThumbnail).toBe(12)
    expect(buildGeneratedThumbnailPatch({ status: 'icon' }).generatedThumbnail).toBeNull()
  })
})
