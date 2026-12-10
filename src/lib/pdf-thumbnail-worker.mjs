/**
 * Isolated PDF thumbnail renderer.
 * Started as its own Node process so a timeout can SIGKILL native PDF work.
 * Reads the PDF from stdin and writes a WebP to stdout. No database or secrets.
 */
import { getDocumentProxy, renderPageAsImage } from 'unpdf'

const maxEdge = positiveNumber(process.env.PDF_THUMB_MAX_EDGE, 900)
const maxPixels = positiveNumber(process.env.PDF_THUMB_MAX_PIXELS, 1_600_000)
const maxImagePixels = positiveNumber(process.env.PDF_THUMB_MAX_IMAGE_PIXELS, 8_000_000)

function positiveNumber(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function fail(code, message) {
  process.stderr.write(message)
  process.exit(code)
}

function isPasswordError(error) {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  const message = error instanceof Error ? error.message : String(error || '')
  return /password/i.test(name) || /password/i.test(message)
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks)
}

const source = await readStdin()
if (!source.length) fail(1, 'Pusty PDF.')

let pdf
try {
  pdf = await getDocumentProxy(new Uint8Array(source), {
    maxImageSize: maxImagePixels,
    verbosity: 0,
  })
  if (!pdf.numPages) fail(1, 'PDF nie zawiera stron.')
  const page = await pdf.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const pageWidth = viewport.width
  const pageHeight = viewport.height
  if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth < 1 || pageHeight < 1) {
    fail(3, 'Nieprawidłowy rozmiar strony PDF.')
  }
  if (pageWidth > 20_000 || pageHeight > 20_000) {
    fail(3, 'Strona PDF jest zbyt duża, aby utworzyć miniaturę.')
  }

  let scale = Math.min(maxEdge / pageWidth, maxEdge / pageHeight, 2)
  if (pageWidth * scale * pageHeight * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / (pageWidth * pageHeight))
  }
  if (!Number.isFinite(scale) || scale <= 0.05) {
    fail(3, 'Strona PDF jest zbyt duża, aby utworzyć miniaturę.')
  }

  const rendered = await renderPageAsImage(pdf, 1, {
    canvasImport: () => import('@napi-rs/canvas'),
    scale,
    format: 'webp',
    quality: 0.76,
  })
  page.cleanup()
  if (typeof rendered === 'string' || !rendered?.length) fail(1, 'Pusta miniatura PDF.')
  process.stdout.write(Buffer.from(rendered))
} catch (error) {
  if (isPasswordError(error)) fail(2, 'PDF jest zabezpieczony hasłem.')
  const message = error instanceof Error ? error.message : 'Nie udało się odczytać PDF.'
  fail(1, message.slice(0, 180))
} finally {
  if (pdf) {
    await pdf.cleanup?.()
    await pdf.loadingTask?.destroy?.().catch(() => undefined)
  }
}
