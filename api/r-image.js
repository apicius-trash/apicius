// The photo in a link's chat preview, /r/<token>/image (docs/adr/0032): the recipe's cover as a 1200 x 630 JPEG
// under 300 KB (WhatsApp ignores larger preview images). It works only while the link works, and is never cached,
// so a stopped link stops serving it. The cover's signed link stays inside this function.
import sharp from 'sharp'
import { isShareToken } from '../src/lib/linkPreview.js'
import { publicRecipe, isOurStorage } from './_recipe.js'

const MAX_SOURCE_BYTES = 15 * 1024 * 1024
const MAX_OUTPUT_BYTES = 280 * 1024
const QUALITIES = [80, 65, 50, 40, 30]

function notFound(res) {
  res.status(404).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Not found')
}

export default async function handler(req, res) {
  const token = String(req.query.token ?? '')
  if (!isShareToken(token)) return notFound(res)
  const recipe = await publicRecipe(token)
  if (!recipe?.cover_url || !isOurStorage(recipe.cover_url)) return notFound(res)

  try {
    const source = await fetch(recipe.cover_url, { signal: AbortSignal.timeout(8000) })
    if (!source.ok) { await source.body?.cancel(); return notFound(res) }
    const bytes = Buffer.from(await source.arrayBuffer())
    if (bytes.length > MAX_SOURCE_BYTES) return notFound(res)

    const base = sharp(bytes, { failOn: 'none' }).rotate().resize(1200, 630, { fit: 'cover' })
    let out = null
    for (const quality of QUALITIES) {
      out = await base.clone().jpeg({ quality, mozjpeg: true }).toBuffer()
      if (out.length <= MAX_OUTPUT_BYTES) break
    }
    res.status(200).setHeader('Content-Type', 'image/jpeg').setHeader('X-Robots-Tag', 'noindex, nofollow').send(out)
  } catch {
    notFound(res)
  }
}
