import { GetObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import { resolveObjectStorageConfig, type ObjectStorageConfig } from '@/lib/storage'
import { MAX_DOWNLOAD_BYTES } from '@/lib/uploads'

type StoredDownload = {
  filename?: string | null
  url?: string | null
  prefix?: string | null
  objectKey?: string | null
}

async function streamToBuffer(body: AsyncIterable<Uint8Array> | Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of body) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += bytes.length
    if (total > maxBytes) {
      throw new Error('Plik jest zbyt duży, aby odczytać go do miniatury.')
    }
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

function localCandidates(doc: StoredDownload): string[] {
  if (!doc.filename) return []
  const root = path.resolve(process.cwd(), 'downloads')
  const prefix = doc.prefix?.replace(/^\/+|\/+$/g, '')
  return [
    prefix ? path.join(root, prefix, doc.filename) : '',
    path.join(root, doc.filename),
  ].filter(Boolean)
}

async function readLocal(doc: StoredDownload): Promise<Buffer | null> {
  for (const candidate of localCandidates(doc)) {
    if (!candidate.startsWith(path.resolve(process.cwd(), 'downloads'))) continue
    if (!existsSync(candidate)) continue
    const bytes = await readFile(candidate)
    if (bytes.length > MAX_DOWNLOAD_BYTES) return null
    return bytes
  }
  return null
}

function isPrivateApiUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host.endsWith('.r2.cloudflarestorage.com') || host.includes('amazonaws.com')
  } catch {
    return true
  }
}

async function readHttp(url: string | null | undefined): Promise<Buffer | null> {
  if (!url || !/^https?:\/\//i.test(url) || isPrivateApiUrl(url)) return null
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'follow' })
  if (!response.ok || !response.body) return null
  const length = Number(response.headers.get('content-length') || 0)
  if (length > MAX_DOWNLOAD_BYTES) return null
  const reader = response.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > MAX_DOWNLOAD_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(Buffer.from(value))
  }
  return chunks.length ? Buffer.concat(chunks) : null
}

let s3Client: S3Client | null = null
let s3ClientKey = ''

function clientFor(storage: ObjectStorageConfig): S3Client {
  const key = `${storage.endpoint}:${storage.accessKeyId}:${storage.bucket}`
  if (!s3Client || s3ClientKey !== key) {
    s3Client = new S3Client({
      region: storage.region,
      endpoint: storage.endpoint || undefined,
      forcePathStyle: storage.forcePathStyle,
      credentials: {
        accessKeyId: storage.accessKeyId,
        secretAccessKey: storage.secretAccessKey,
      },
    })
    s3ClientKey = key
  }
  return s3Client
}

async function readObject(storage: ObjectStorageConfig, key: string): Promise<Buffer | null> {
  try {
    const response = await clientFor(storage).send(
      new GetObjectCommand({
        Bucket: storage.bucket,
        Key: key,
      }),
    )
    if (!response.Body) return null
    if (response.ContentLength && response.ContentLength > MAX_DOWNLOAD_BYTES) return null
    return await streamToBuffer(response.Body as Readable, MAX_DOWNLOAD_BYTES)
  } catch (error) {
    if (error instanceof NoSuchKey || (error as { name?: string }).name === 'NoSuchKey') return null
    throw error
  }
}

async function readFromStorage(doc: StoredDownload, storage: ObjectStorageConfig): Promise<Buffer | null> {
  if (!storage.enabled || !doc.filename) return null
  const prefix = (doc.prefix || 'downloads').replace(/^\/+|\/+$/g, '')
  const keys = [doc.objectKey, `${prefix}/${doc.filename}`, doc.filename].filter(
    (key): key is string => Boolean(key),
  )
  const unique = [...new Set(keys)]
  for (const key of unique) {
    const bytes = await readObject(storage, key)
    if (bytes) return bytes
  }
  return null
}

/** Reads a stored download without logging credentials or object bodies. */
export async function readStoredDownload(doc: StoredDownload): Promise<Buffer | null> {
  const storage = resolveObjectStorageConfig()
  if (storage.enabled) {
    try {
      const fromR2 = await readFromStorage(doc, storage)
      if (fromR2) return fromR2
    } catch {
      // Fall through to local disk and the public URL.
    }
  }

  const local = await readLocal(doc)
  if (local) return local
  return readHttp(doc.url)
}
