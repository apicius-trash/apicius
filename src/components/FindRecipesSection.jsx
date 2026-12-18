import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, ExternalLink, Link2, Loader2, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { checkRecipeUrl } from '../../supabase/functions/_shared/recipeLink.ts'
import { photoDishes } from '@/lib/foodDishes'
import { findRecipes, importRecipeForPhoto, importRecipeLink, photoRecipes, unlinkPhotoRecipe } from '@/hooks/useFoodPhotos'

// Recipes for the dishes of a food photo (one search per plate since 18 Dec 2026, docs/adr/0034; a recipe I add is linked to the photo, not a plate) (docs/adr/0012 point 7, F4). "Find recipes" shows up to
// 3 pages from Google (with Google's Search Suggestions, as the Gemini API terms require); nothing
// is stored and the app never opens them itself. I open one, copy its address and paste it
// below: that runs the normal link import, and the new recipe is linked to this photo.
// On a friend's or group's photo (mine={false}, 7 Dec 2026) the search is the same, but the recipe
// I add goes to my own catalogue without being linked to their photo, and I can't unlink.
export default function FindRecipesSection({ photo, mine = true }) {
  const navigate = useNavigate()
  const [linked, setLinked] = useState(null)
  const [found, setFound] = useState({}) // plate position → { pages, suggestionsHtml }
  const [searching, setSearching] = useState(null) // the plate position being searched
  const dishes = photoDishes(photo)
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  const check = text.trim() ? checkRecipeUrl(text) : null

  useEffect(() => {
    setFound({}); setText(''); setLinked(null)
    let live = true
    photoRecipes(photo.id).then(rows => { if (live) setLinked(shownLinks(rows)) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.id])

  // On someone else's photo only ready recipes are listed, as the map's photo sheet always did.
  const shownLinks = (rows) => (mine ? rows : rows.filter(r => r.recipe.status === 'ready'))

  async function search(position) {
    setSearching(position)
    const result = await findRecipes(photo.id, position)
    setSearching(null)
    if (result.message) { toast.error(result.message); return }
    setFound(f => ({ ...f, [position]: result }))
  }

  async function add(e) {
    e.preventDefault()
    if (!check?.ok) return
    setAdding(true)
    const { message } = mine ? await importRecipeForPhoto(photo.id, check.url) : await importRecipeLink(check.url)
    setAdding(false)
    if (message) { toast.error(message); return }
    toast.success('Reading the recipe… it appears in your recipes in about a minute.')
    setText('')
    if (mine) setLinked(shownLinks(await photoRecipes(photo.id)))
  }

  async function unlink(recipeId) {
    const { message } = await unlinkPhotoRecipe(photo.id, recipeId)
    if (message) { toast.error(message); return }
    setLinked(list => (list ?? []).filter(r => r.recipe_id !== recipeId))
  }

  if (dishes.length === 0) return null
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{dishes.length === 1 ? `Recipes for ${dishes[0].name}` : 'Recipes'}</h3>

      {linked?.length > 0 && (
        <ul className="space-y-1">
          {linked.map(r => (
            <li key={r.recipe_id} className="flex items-center gap-2 text-sm">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <button type="button" className="min-w-0 truncate text-left font-medium underline underline-offset-2"
                onClick={() => navigate('/recipes', { state: { openRecipeId: r.recipe_id } })}>
                {r.recipe?.name ?? (r.recipe?.status === 'ready' ? r.recipe?.filename : 'Reading the recipe…')}
              </button>
              {mine && (
                <button type="button" aria-label="Unlink this recipe from the photo" onClick={() => unlink(r.recipe_id)}
                  className="ml-auto rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {dishes.map(d => {
        const result = found[d.position]
        return (
          <div key={d.position} className="space-y-2">
            <Button type="button" size="sm" variant="outline" onClick={() => search(d.position)} disabled={searching !== null}>
              {searching === d.position ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              {result ? 'Search again' : dishes.length === 1 ? 'Find recipes for this dish' : `Find recipes for ${d.name}`}
            </Button>

            {result && (
              <div className="space-y-2 rounded-[14px] border border-border p-3">
                <ul className="space-y-1.5">
                  {result.pages.map(p => (
                    <li key={p.url}>
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2">
                        {p.title} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
                {result.suggestionsHtml && (
                  // Google's Search Suggestions, shown as Google sent them; sandboxed (no scripts),
                  // links open in a new tab.
                  <iframe
                    title="Google Search Suggestions"
                    srcDoc={`<base target="_blank">${result.suggestionsHtml}`}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    className="h-20 w-full rounded-lg border-0 bg-white"
                  />
                )}
                <p className="text-[12px] text-muted-foreground">Results from Google Search. Open one, and if you like it, copy its address and paste it below.</p>
              </div>
            )}
          </div>
        )
      })}

      <form onSubmit={add} className="space-y-1">
        <label htmlFor={`recipe-link-${photo.id}`} className="text-[12px] text-muted-foreground">{mine ? 'Add a recipe for this photo by pasting its link' : 'Add a recipe to your recipes by pasting its link'}</label>
        <div className="flex gap-2">
          <Input id={`recipe-link-${photo.id}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://…" inputMode="url" />
          <Button type="submit" size="sm" disabled={adding || !check?.ok} className="h-10 rounded-full px-4">
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Add
          </Button>
        </div>
        {check && !check.ok && <p className="text-[12px] text-destructive">{check.message}</p>}
      </form>
    </section>
  )
}
