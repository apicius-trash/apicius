// The picture in a menu link's chat preview, /m/<token>/image (docs/adr/0032, decision 9): a collage of up to four
// dish photos as a 1200 x 630 JPEG under 300 KB (WhatsApp ignores larger preview images). It works only while the
// link works, and is never cached, so a stopped link stops serving it. The covers' signed links stay inside this function.
import sharp from 'sharp'
import { isShareToken } from '../src/lib/linkPreview.js'
import { COLLAGE, collagePicks, collageLayout } from '../src/lib/menuPreview.js'
import { isOurStorage } from './_recipe.js'
import { publicMenu } from './_menu.js'

const MAX_SOURCE_BYTES = 15 * 1024 * 1024
const MAX_OUTPUT_BYTES = 280 * 1024
const QUALITIES = [80, 65, 50, 40, 30]

function notFound(res) {
  res.status(404).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Not found')
}

/** One cover's bytes, or null when it is not ours, too big or cannot be fetched. */
async function fetchCover(url) {
  if (!isOurStorage(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) { await res.body?.cancel(); return null }
    const bytes = Buffer.from(await res.arrayBuffer())
    return bytes.length > MAX_SOURCE_BYTES ? null : bytes
  } catch {
    return null
  }
}

export default async function handler(req, res) {
  const token = String(req.query.token ?? '')
  if (!isShareToken(token)) return notFound(res)
  const menu = await publicMenu(token)
  if (!menu) return notFound(res)

  try {
    // A photo that cannot be fetched is left out and the rest are laid out again.
    const fetched = await Promise.all(collagePicks(menu.items).map(item => fetchCover(item.cover_url)))
    const photos = fetched.filter(Boolean)
    if (photos.length === 0) return notFound(res)

    const rects = collageLayout(photos.length)
    const tiles = await Promise.all(photos.map((bytes, i) =>
      sharp(bytes, { failOn: 'none' }).rotate().resize(rects[i].w, rects[i].h, { fit: 'cover' }).toBuffer()))
    // One thin gap would need more code; the tiles meet edge to edge.
    const flat = await sharp({ create: { width: COLLAGE.width, height: COLLAGE.height, channels: 3, background: '#ffffff' } })
      .composite(tiles.map((input, i) => ({ input, left: rects[i].x, top: rects[i].y })))
      .png({ compressionLevel: 1 })
      .toBuffer()

    let out = null
    for (const quality of QUALITIES) {
      out = await sharp(flat).jpeg({ quality, mozjpeg: true }).toBuffer()
      if (out.length <= MAX_OUTPUT_BYTES) break
    }
    res.status(200).setHeader('Content-Type', 'image/jpeg').setHeader('X-Robots-Tag', 'noindex, nofollow').send(out)
  } catch {
    notFound(res)
  }
}
