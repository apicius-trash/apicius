// The page of a menu link, /m/<token> (docs/adr/0032, decision 9): the app's own index.html with this menu's name,
// description and collage in the head, so chat apps (which do not run JavaScript) can show a preview.
// Anything that goes wrong serves the page as it is; the app then loads the menu itself, as before.
import { isShareToken, withPreview } from '../src/lib/linkPreview.js'
import { menuPreviewTags } from '../src/lib/menuPreview.js'
import { publicMenu } from './_menu.js'
import { loadPage } from './_page.js'

export default async function handler(req, res) {
  const origin = `https://${req.headers.host}`
  const html = await loadPage(origin)
  if (!html) {
    res.status(502).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Could not load the page. Reload in a moment.')
    return
  }
  const token = String(req.query.token ?? '')
  let out = html
  if (isShareToken(token)) {
    const menu = await publicMenu(token)
    if (menu) out = withPreview(html, menuPreviewTags(menu, origin, token))
  }
  res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(out)
}
