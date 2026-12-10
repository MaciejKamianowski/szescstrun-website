import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** One thumbnail render at a time, so a PDF cannot stack native memory on Railway. */
export const THUMBNAIL_CONCURRENCY = 1

let activeRenders = 0
const renderQueue: Array<() => void> = []

export function withThumbnailSlot<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeRenders += 1
      task()
        .then(resolve, reject)
        .finally(() => {
          activeRenders -= 1
          const next = renderQueue.shift()
          if (next) next()
        })
    }

    if (activeRenders < THUMBNAIL_CONCURRENCY) start()
    else renderQueue.push(start)
  })
}

export type IsolatedResult = {
  code: number | null
  signal: NodeJS.Signals | null
  stdout: Buffer
  stderr: string
}

const SECRET_ENV = [
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'RESEND_API_KEY',
  'CONTACT_EMAIL_TO',
  'EMAIL_FROM',
  'TURNSTILE_SECRET_KEY',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_ENDPOINT',
  'R2_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
]

export function pdfThumbnailWorkerPath(): string {
  const candidates = [
    fileURLToPath(new URL('./pdf-thumbnail-worker.mjs', import.meta.url)),
    path.join(process.cwd(), 'src/lib/pdf-thumbnail-worker.mjs'),
  ]
  const found = candidates.find((candidate) => fs.existsSync(candidate))
  if (!found) {
    throw new Error('Brak procesu miniatury PDF.')
  }
  return found
}

/**
 * Runs a Node script in a separate process with a hard time limit.
 * SIGKILL stops native PDF/canvas work that a Promise timeout cannot cancel.
 */
export function runIsolatedScript(options: {
  scriptPath: string
  input: Buffer
  timeoutMs: number
  maxOldSpaceMb?: number
  env?: Record<string, string>
}): Promise<IsolatedResult> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LANG: process.env.LANG,
      NODE_ENV: process.env.NODE_ENV,
      ...options.env,
    }
    for (const key of SECRET_ENV) delete env[key]

    const child = spawn(
      process.execPath,
      [`--max-old-space-size=${options.maxOldSpaceMb ?? 256}`, options.scriptPath],
      { stdio: ['pipe', 'pipe', 'pipe'], env },
    )

    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let settled = false
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, options.timeoutMs)

    const finish = (result: IsolatedResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.stdin.on('error', () => undefined)
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      finish({
        code,
        signal,
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr).toString('utf8').slice(0, 500),
      })
    })
    child.stdin.end(options.input)
  })
}
