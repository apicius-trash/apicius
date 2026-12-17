// The page of a share link, /r/<token> (docs/adr/0032): the app's own index.html with this recipe's name,
// description and photo in the head, so chat apps (which do not run JavaScript) can show a preview.
// Anything that goes wrong serves the page as it is; the app then loads the recipe itself, as before.
import { isShareToken, previewTags, withPreview } from '../src/lib/linkPreview.js'
import { publicRecipe } from './_recipe.js'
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
    const recipe = await publicRecipe(token)
    if (recipe) out = withPreview(html, previewTags(recipe, origin, token))
  }
  res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(out)
}
