export const DOWNLOAD_FILE_KINDS = [
  'pdf',
  'image',
  'audio',
  'guitar-pro',
  'archive',
  'document',
  'other',
] as const

export type DownloadFileKind = (typeof DOWNLOAD_FILE_KINDS)[number]

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a'])
const GUITAR_PRO_EXTENSIONS = new Set(['gp', 'gp3', 'gp4', 'gp5', 'gpx'])

const EXTENSION_LABELS: Record<string, string> = {
  pdf: 'PDF',
  jpg: 'JPG',
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  mp3: 'MP3',
  wav: 'WAV',
  m4a: 'M4A',
  zip: 'ZIP',
  doc: 'DOC',
  docx: 'DOCX',
  gp: 'GP',
  gp3: 'GP3',
  gp4: 'GP4',
  gp5: 'GP5',
  gpx: 'GPX',
}

export function fileExtension(name?: string | null): string {
  const base = name?.split(/[/\\]/).pop()?.trim().toLowerCase() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return ''
  return base.slice(dot + 1)
}

export function normalizeMime(mime?: string | null): string {
  return mime?.split(';')[0]?.trim().toLowerCase() || ''
}

function asBuffer(data: Uint8Array): Buffer {
  if (Buffer.isBuffer(data)) return data
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
}

function ascii(bytes: Buffer, start: number, end: number): string {
  if (bytes.length < end) return ''
  return bytes.subarray(start, end).toString('ascii')
}

function startsWithPdf(bytes: Buffer): boolean {
  const head = bytes.subarray(0, 16).toString('latin1').replace(/^\uFEFF/, '').trimStart()
  return head.startsWith('%PDF')
}

function isZip(bytes: Buffer): boolean {
  return (
    ascii(bytes, 0, 2) === 'PK' &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
  )
}

function isMp3(bytes: Buffer, name?: string | null, mime?: string | null): boolean {
  if (ascii(bytes, 0, 3) === 'ID3') return true
  const ext = fileExtension(name)
  const normalized = normalizeMime(mime)
  const declared = ext === 'mp3' || normalized === 'audio/mpeg' || normalized === 'audio/mp3'
  if (!declared || bytes.length < 2) return false
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0
}

function isM4a(bytes: Buffer, name?: string | null, mime?: string | null): boolean {
  if (ascii(bytes, 4, 8) !== 'ftyp') return false
  const ext = fileExtension(name)
  const normalized = normalizeMime(mime)
  return ext === 'm4a' || ext === 'mp4' || normalized === 'audio/mp4' || normalized === 'audio/x-m4a'
}

function hasGuitarProHeader(bytes: Buffer): boolean {
  const head = bytes.subarray(0, 128).toString('latin1').toUpperCase()
  return head.includes('FICHIER GUITAR PRO') || head.includes('FICHIER GUITARE PRO')
}

function kindFromZip(bytes: Buffer): DownloadFileKind {
  if (bytes.includes(Buffer.from('word/'))) return 'document'
  if (
    bytes.includes(Buffer.from('score.gpif')) ||
    bytes.includes(Buffer.from('Content/score.gp'))
  ) {
    return 'guitar-pro'
  }
  return 'archive'
}

/** Real file type from magic bytes. Extension is only a tie-breaker for MP3 and M4A. */
export function kindFromMagic(
  data: Uint8Array,
  name?: string | null,
  mime?: string | null,
): DownloadFileKind {
  const bytes = asBuffer(data)
  if (bytes.length < 4) return 'other'
  if (startsWithPdf(bytes)) return 'pdf'
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'image'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image'
  if (ascii(bytes, 0, 4) === 'RIFF' && bytes.length >= 12) {
    const marker = ascii(bytes, 8, 12)
    if (marker === 'WEBP') return 'image'
    if (marker === 'WAVE') return 'audio'
  }
  if (
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return 'document'
  }
  if (isZip(bytes)) return kindFromZip(bytes)
  if (hasGuitarProHeader(bytes)) return 'guitar-pro'
  if (isMp3(bytes, name, mime)) return 'audio'
  if (isM4a(bytes, name, mime)) return 'audio'
  return 'other'
}

/** Best-effort kind when the bytes are not available (labels, backfill planning). */
export function inferFileKind(name?: string | null, mime?: string | null): DownloadFileKind {
  const ext = fileExtension(name)
  const normalized = normalizeMime(mime)
  if (normalized === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (normalized.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (normalized.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) return 'audio'
  if (GUITAR_PRO_EXTENSIONS.has(ext)) return 'guitar-pro'
  if (normalized.includes('zip') || ext === 'zip') return 'archive'
  if (
    ext === 'doc' ||
    ext === 'docx' ||
    normalized === 'application/msword' ||
    normalized.includes('wordprocessingml')
  ) {
    return 'document'
  }
  return 'other'
}

export function detectFileKind(
  data: Uint8Array | null | undefined,
  name?: string | null,
  mime?: string | null,
): DownloadFileKind {
  if (data && data.byteLength > 0) return kindFromMagic(data, name, mime)
  return inferFileKind(name, mime)
}

export function isAllowedDownloadKind(kind: DownloadFileKind): boolean {
  return kind !== 'other'
}

export function needsGeneratedThumbnail(kind: DownloadFileKind): boolean {
  return kind === 'pdf' || kind === 'image'
}

export function formatLabel(
  name?: string | null,
  mime?: string | null,
  kind?: DownloadFileKind,
): string {
  const ext = fileExtension(name)
  if (ext && EXTENSION_LABELS[ext]) return EXTENSION_LABELS[ext]
  const resolved = kind || inferFileKind(name, mime)
  if (resolved === 'pdf') return 'PDF'
  if (resolved === 'image') return 'Obraz'
  if (resolved === 'audio') return 'Audio'
  if (resolved === 'guitar-pro') return 'Guitar Pro'
  if (resolved === 'archive') return 'ZIP'
  if (resolved === 'document') return 'Dokument'
  return 'Plik'
}
