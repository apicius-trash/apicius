// Renders a cover thumbnail for a recipe PDF, entirely in the browser.
//
// Why this works where a raw JPEG 2000 decoder didn't: HelloFresh cards embed
// their hero photo as a JPEG 2000 (JPX) image inside the PDF, and there's no
// good lightweight WASM decoder for that format on its own. But pdf.js (the
// engine behind Chrome's and Firefox's built-in PDF viewers) already ships a
// JPX decoder internally, because it has to be able to render *any* PDF,
// JPEG-2000 images included. So instead of extracting and decoding the image
// ourselves, we let pdf.js render the whole first page to a <canvas> and crop
// the top portion, which is where HelloFresh puts the photo.
import * as pdfjsLib from 'pdfjs-dist'
import { findImageRectsOnPage } from '@/lib/pdfStepImages'
import { rankCoverCandidates } from '@/lib/pdfCoverPick'
import { imageRgba } from '@/lib/pdfImageData'
import { PDFJS_SAFE_OPTIONS } from '@/lib/pdfUtils'

// eslint-disable-next-line import/no-unresolved
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

// pdf.js v6+ decodes JPEG 2000 (JPX) images — exactly what HelloFresh's cover
// photos are — via a separate WebAssembly module, not the worker bundle
// itself. It has to be told where to find it via `wasmUrl` on getDocument()
// (below), a directory it appends filenames like "openjpeg.wasm" to.
// Without this, JPX images silently fail to decode and render as blank —
// the render doesn't throw, so this is easy to miss. The wasm files are
// copied from node_modules/pdfjs-dist/wasm/ into public/pdfjs-wasm/ (see
// that folder's contents) since pdf.js needs them at their original
// filenames, which Vite's normal asset pipeline doesn't guarantee — if
// pdfjs-dist is ever upgraded, re-copy that folder.
const PDFJS_WASM_URL = '/pdfjs-wasm/'

// Fraction of the rendered page height to keep. HelloFresh's card layout puts
// the hero photo across roughly the top ~40-45% of the page, with the title
// and ingredient list below — this is a starting guess, tune it once you can
// see real output against an actual recipe card.
const DEFAULT_CROP_RATIO = 0.42
const RENDER_SCALE = 1.5
const JPEG_QUALITY = 0.85

// Some HelloFresh cards embed their hero photo in a way pdf.js's WASM JPX
// decoder silently fails to decode (a known pdf.js limitation, see
// https://github.com/mozilla/pdf.js/issues/19517) — the render call succeeds
// and doesn't throw, but the photo area comes out as a flat, uniform block
// (usually white) while the text/logo above it renders fine. A real food
// photo always has texture, shadows, and color variation, so we can catch
// this by sampling pixel luminance in the lower part of the crop (below
// where the title/logo header sits) and checking whether it's suspiciously
// uniform. If so, we treat it the same as any other render failure: no
// cover is better than a broken-looking one.
const BLANK_SAMPLE_TOP_RATIO = 0.4 // skip the top of the crop (title/logo/header)
const BLANK_SAMPLE_STEP_PX = 4 // sample every 4th pixel (in RGBA units) for speed
const BLANK_STDDEV_THRESHOLD = 10 // luminance std-dev below this reads as "flat"

function isCropSuspiciouslyBlank(cropCanvas, topRatio = BLANK_SAMPLE_TOP_RATIO) {
  const sampleTop = Math.round(cropCanvas.height * topRatio)
  const sampleHeight = cropCanvas.height - sampleTop
  if (sampleHeight <= 0) return false

  const { data } = cropCanvas
    .getContext('2d')
    .getImageData(0, sampleTop, cropCanvas.width, sampleHeight)

  let sum = 0
  let sumSq = 0
  let count = 0
  for (let i = 0; i < data.length; i += 4 * BLANK_SAMPLE_STEP_PX) {
    const luminance = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    sum += luminance
    sumSq += luminance * luminance
    count += 1
  }
  if (count === 0) return false

  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  return Math.sqrt(variance) < BLANK_STDDEV_THRESHOLD
}

// Pages searched for the dish photo. HelloFresh puts it on page 1; other PDFs sometimes a
// little later. Capped so a long cookbook PDF doesn't take ages.
const MAX_PAGES_SEARCHED = 3

async function renderPage(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber)
  const viewport = page.getViewport({ scale: RENDER_SCALE })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
  return { page, viewport, canvas }
}

function crop(pageCanvas, x, y, width, height) {
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  out.getContext('2d').drawImage(pageCanvas, x, y, width, height, 0, 0, width, height)
  return out
}

function cropRect(pageCanvas, rect) {
  const x = Math.max(0, Math.round(rect.x0))
  const y = Math.max(0, Math.round(rect.y0))
  const width = Math.min(pageCanvas.width, Math.round(rect.x1)) - x
  const height = Math.min(pageCanvas.height, Math.round(rect.y1)) - y
  if (width <= 0 || height <= 0) return null
  return crop(pageCanvas, x, y, width, height)
}

// Largest side of a cover taken from a whole image; bigger photos are scaled down.
const MAX_COVER_PX = 1400

// The whole decoded image behind an on-page rectangle, drawn on a canvas — or null when
// pdf.js can't hand it over (the caller then crops what shows on the page).
async function wholeImage(page, objId) {
  if (!objId) return null
  const store = objId.startsWith('g_') ? page.commonObjs : page.objs
  const img = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 3000)
    try {
      store.get(objId, (value) => { clearTimeout(timer); resolve(value) })
    } catch {
      clearTimeout(timer)
      resolve(null)
    }
  })
  if (!img?.width || !img?.height) return null

  const scale = Math.min(1, MAX_COVER_PX / Math.max(img.width, img.height))
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(img.width * scale))
  out.height = Math.max(1, Math.round(img.height * scale))
  const ctx = out.getContext('2d')

  if (img.bitmap) {
    ctx.drawImage(img.bitmap, 0, 0, out.width, out.height)
    return out
  }
  const rgba = imageRgba(img)
  if (!rgba) return null
  const full = document.createElement('canvas')
  full.width = img.width
  full.height = img.height
  full.getContext('2d').putImageData(new ImageData(rgba, img.width, img.height), 0, 0)
  ctx.drawImage(full, 0, 0, out.width, out.height)
  return out
}

const toJpeg = (canvas) => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))

/**
 * Makes a cover JPEG Blob for a PDF (given as an ArrayBuffer), trying in order (7 Dec 2026):
 *   1. the dish photo printed in the PDF — the largest photo-shaped image on the first
 *      few pages, taken whole even when it runs across a page break (the next largest if
 *      it comes out blank);
 *   2. the top of page 1 (where HelloFresh puts its photo), as before;
 *   3. the whole of page 1.
 * Returns null (never throws) if rendering fails for any reason — cover generation is a
 * nice-to-have and should never block an upload or a backfill.
 */
export async function renderPdfCoverBlob(arrayBuffer, { cropRatio = DEFAULT_CROP_RATIO } = {}) {
  try {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, wasmUrl: PDFJS_WASM_URL, ...PDFJS_SAFE_OPTIONS }).promise
    const pageCount = Math.min(pdf.numPages, MAX_PAGES_SEARCHED)

    const rendered = []
    const rectsByPage = []
    for (let n = 1; n <= pageCount; n++) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const r = await renderPage(pdf, n)
        // eslint-disable-next-line no-await-in-loop
        const ops = await r.page.getOperatorList()
        rendered.push(r)
        rectsByPage.push(findImageRectsOnPage(ops, r.viewport))
      } catch (err) {
        console.warn(`Cover: couldn't read page ${n}:`, err)
        rendered.push(null)
        rectsByPage.push([])
      }
    }

    for (const { page, rect } of rankCoverCandidates(rectsByPage)) {
      const r = rendered[page - 1]
      if (!r) continue
      // The whole image first (a photo split across a page break), else what shows here.
      // eslint-disable-next-line no-await-in-loop
      const photo = (await wholeImage(r.page, rect.objId).catch(() => null)) ?? cropRect(r.canvas, rect)
      if (photo && !isCropSuspiciouslyBlank(photo, 0)) {
        // eslint-disable-next-line no-await-in-loop
        const blob = await toJpeg(photo)
        if (blob) return blob
      }
    }

    const first = rendered[0]?.canvas
    if (!first) return null

    const top = crop(first, 0, 0, first.width, Math.max(1, Math.round(first.height * cropRatio)))
    if (!isCropSuspiciouslyBlank(top)) return await toJpeg(top)

    console.warn('Cover: no dish photo found and the top of page 1 is blank; using the whole page')
    return await toJpeg(first)
  } catch (err) {
    console.warn('Cover generation failed, continuing without a cover:', err)
    return null
  }
}
