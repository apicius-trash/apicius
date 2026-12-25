import { useEffect, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChefHat, Copy, FileText, Link2, Loader2, Plus, ShoppingBasket, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { COURSES } from '../../supabase/functions/_shared/courses.ts'
import { useMenu, useMenuLink, useMenuSwaps, useCoverUrls, usePickerRecipes, saveMenu, deleteMenu } from '@/hooks/useMenus'
import {
  MENU_LIMITS, checkMenuName, checkMenuNote, checkGuests, addMenuEntry, removeMenuEntry, moveMenuEntry,
  setEntryCourse, setEntryServings, entryServings, menuPicks,
} from '@/lib/menus'
import { swapChoices, entrySwapValue, setEntrySwap } from '@/lib/menuSwaps'
import { menuLinkAddress, pickableRecipes, splitMenuPicks } from '@/lib/menuUi'
import { linkExpiryText } from '@/lib/shareLink'

// One menu (docs/adr/0031): name, note, "Serves N", the recipes in order with a course each. "new" makes a menu.
export default function MenuEdit() {
  const { id: param } = useParams()
  const id = param === 'new' ? null : param
  return <MenuForm key={param} id={id} />
}

function MenuForm({ id }) {
  const navigate = useNavigate()
  const { shoppingList } = useOutletContext()
  const loaded = useMenu(id)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [guests, setGuests] = useState('4')
  const [entries, setEntries] = useState([])
  const [recipes, setRecipes] = useState({})
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const coverUrls = useCoverUrls(recipes)
  const [dishText, setDishText] = useState({}) // what is being typed in a dish's servings box, by recipe id

  // Fill the form once when a saved menu has loaded.
  const { menu, loading, error } = loaded
  useEffect(() => {
    if (!menu) return
    setName(menu.name); setNote(menu.note ?? ''); setGuests(String(menu.guests))
    setEntries(loaded.entries); setRecipes(loaded.recipes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu])

  const change = (setter) => (value) => { setter(value); setDirty(true) }
  const nameCheck = checkMenuName(name)
  const noteCheck = checkMenuNote(note)
  const guestsCheck = checkGuests(guests)
  const ordered = [...entries].sort((a, b) => a.position - b.position)
  const swapsByRecipe = useMenuSwaps(ordered.map(e => e.recipe_id))

  function addRecipe(recipe) {
    const result = addMenuEntry(entries, recipe)
    if (!result.ok) { toast.error(result.message); return }
    setEntries(result.entries); setRecipes(r => ({ ...r, [recipe.id]: recipe })); setDirty(true)
  }
  const remove = (recipeId) => { setEntries(removeMenuEntry(entries, recipeId)); setDirty(true) }
  const move = (recipeId, delta) => { setEntries(moveMenuEntry(entries, recipeId, delta)); setDirty(true) }
  function course(recipeId, value) {
    const result = setEntryCourse(entries, recipeId, value || null)
    if (result.ok) { setEntries(result.entries); setDirty(true) }
  }

  // A dish's own servings box: typing a good number sets it, emptying the box returns the dish to the menu's number.
  function dishServings(recipeId, text) {
    setDishText(t => ({ ...t, [recipeId]: text }))
    const result = setEntryServings(entries, recipeId, text)
    if (result.ok) { setEntries(result.entries); setDirty(true) }
  }

  // "Cook this menu" uses the saved menu, so unsaved changes are saved first.
  async function cook() {
    if (dirty) {
      if (!nameCheck.ok) { toast.error(nameCheck.message); return }
      if (!noteCheck.ok) { toast.error(noteCheck.message); return }
      if (!guestsCheck.ok) { toast.error(guestsCheck.message); return }
      setBusy(true)
      const result = await saveMenu({ id, name: nameCheck.name, note: noteCheck.note, guests: guestsCheck.guests, entries })
      setBusy(false)
      if (result.message) { toast.error(result.message); return }
      setDirty(false)
    }
    navigate(`/menus/${id}/cook`)
  }

  function swap(recipeId, value) { setEntries(setEntrySwap(entries, recipeId, value)); setDirty(true) }

  async function save() {
    if (!nameCheck.ok) { toast.error(nameCheck.message); return }
    if (!noteCheck.ok) { toast.error(noteCheck.message); return }
    if (!guestsCheck.ok) { toast.error(guestsCheck.message); return }
    setBusy(true)
    const result = await saveMenu({ id, name: nameCheck.name, note: noteCheck.note, guests: guestsCheck.guests, entries })
    setBusy(false)
    if (result.message) { toast.error(result.message); return }
    setDirty(false)
    toast.success('Menu saved')
    if (!id) navigate(`/menus/${result.id}`, { replace: true })
  }

  // Opens a recipe of this menu. Unsaved changes would be lost, so it asks first.
  function openRecipe(recipeId) {
    if (dirty && !window.confirm('You have unsaved changes to this menu. Open the recipe and discard them?')) return
    navigate('/recipes', { state: { openRecipeId: recipeId } })
  }

  async function removeMenu() {
    if (!window.confirm('Delete this menu? Its link stops working.')) return
    const message = await deleteMenu(id)
    if (message) { toast.error(message); return }
    toast.success('Menu deleted')
    navigate('/menus', { replace: true })
  }

  function addToList() {
    if (!guestsCheck.ok) { toast.error(guestsCheck.message); return }
    const { add, alreadyCount } = splitMenuPicks(menuPicks(entries, guestsCheck.guests), shoppingList.selectedIds)
    for (const pick of add) {
      const recipe = recipes[pick.recipe_id]
      if (recipe) shoppingList.addRecipeWithSwap(recipe, pick.swap_id, pick.swap_mode, pick.servings)
    }
    const text = `${add.length} ${add.length === 1 ? 'recipe' : 'recipes'} added for ${guestsCheck.guests} ${guestsCheck.guests === 1 ? 'guest' : 'guests'}`
    toast.success(alreadyCount > 0 ? `${text}. ${alreadyCount} already on your list stayed as they were.` : text)
  }

  if (loading) return <p className="flex items-center gap-2 px-6 py-12 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
  if (error) return <div className="px-6 py-12 text-sm"><p className="text-destructive" role="alert">{error}</p><Link to="/menus" className="font-semibold text-primary-text underline">Back to menus</Link></div>

  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-6 px-4 py-8 lg:px-6 lg:py-12">
      <div className="flex flex-col gap-2">
        <Link to="/menus" className="text-sm font-semibold text-primary-text underline underline-offset-2">← Menus</Link>
        <h1 className="text-3xl font-bold leading-tight tracking-[-0.02em]">{id ? 'Edit menu' : 'New menu'}</h1>
      </div>

      <div className="flex flex-col gap-4 rounded-[18px] border border-border bg-card p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="menu-name" className="text-sm font-medium">Name</label>
          <input id="menu-name" value={name} maxLength={MENU_LIMITS.name + 20} onChange={e => change(setName)(e.target.value)}
            placeholder="Christmas dinner" className="h-11 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="menu-guests" className="text-sm font-medium">Serves</label>
          <input id="menu-guests" inputMode="numeric" value={guests} onChange={e => change(setGuests)(e.target.value)}
            className="h-11 w-28 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring" />
          <p className={`text-xs ${guestsCheck.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
            {guestsCheck.ok ? 'Every recipe is scaled to this many guests, on the shopping list and on the shared page.' : guestsCheck.message}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="menu-note" className="text-sm font-medium">Note (optional)</label>
          <textarea id="menu-note" rows={2} value={note} onChange={e => change(setNote)(e.target.value)}
            placeholder="Dinner at 6. Please tell me about allergies."
            className="rounded-xl border border-input bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring" />
          <p className={`text-xs ${noteCheck.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
            {noteCheck.ok ? `${note.trim().length} / ${MENU_LIMITS.note}. Visitors with the link can read it.` : noteCheck.message}
          </p>
        </div>
      </div>

      <section className="flex flex-col gap-3" aria-label="Recipes on this menu">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Recipes{ordered.length ? ` · ${ordered.length}` : ''}</h2>
          <Button variant="outline" onClick={() => setPicking(p => !p)} className="h-10 rounded-full px-4 font-semibold">
            <Plus className="h-4 w-4" /> Add a recipe
          </Button>
        </div>
        {picking && <RecipePicker entries={entries} onAdd={addRecipe} onClose={() => setPicking(false)} />}
        {ordered.length === 0 ? (
          <p className="rounded-[18px] border border-dashed border-input bg-card px-6 py-8 text-center text-sm text-muted-foreground">No recipes yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {ordered.map((e, i) => {
              const choices = swapChoices(recipes[e.recipe_id], swapsByRecipe[e.recipe_id])
              return (
                <li key={e.recipe_id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3">
                  <button type="button" onClick={() => openRecipe(e.recipe_id)} aria-label={`Open ${recipes[e.recipe_id]?.name ?? 'recipe'}`}
                    className="flex min-w-0 flex-1 basis-48 items-center gap-3 text-left hover:opacity-90">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                      {coverUrls[recipes[e.recipe_id]?.cover_path]
                        ? <img src={coverUrls[recipes[e.recipe_id].cover_path]} alt="" className="h-full w-full object-cover" />
                        : <FileText className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 truncate text-[15px] font-semibold">{recipes[e.recipe_id]?.name ?? 'Recipe'}</span>
                  </button>
                  <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    Serves
                    <input aria-label={`Servings for ${recipes[e.recipe_id]?.name ?? 'recipe'}`} inputMode="numeric"
                      value={dishText[e.recipe_id] ?? String(entryServings(e, guestsCheck.ok ? guestsCheck.guests : 4))}
                      onChange={ev => dishServings(e.recipe_id, ev.target.value)}
                      onBlur={() => setDishText(t => { const { [e.recipe_id]: _gone, ...rest } = t; return rest })}
                      className={`h-10 w-16 rounded-xl border bg-background px-2 text-center text-sm text-foreground outline-none focus:ring-2 focus:ring-ring ${e.servings ? 'border-primary' : 'border-input'}`} />
                  </label>
                  <select aria-label="Course" value={e.course ?? ''} onChange={ev => course(e.recipe_id, ev.target.value)}
                    className="h-10 rounded-xl border border-input bg-background px-2 text-sm">
                    <option value="">No course</option>
                    {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {choices.length > 1 && (
                    <select aria-label="Protein swap" value={entrySwapValue(e, choices)} onChange={ev => swap(e.recipe_id, ev.target.value)}
                      className="h-10 max-w-[16rem] rounded-xl border border-input bg-background px-2 text-sm">
                      {choices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  )}
                  <Button variant="ghost" size="icon" aria-label="Move up" disabled={i === 0} onClick={() => move(e.recipe_id, -1)}><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Move down" disabled={i === ordered.length - 1} onClick={() => move(e.recipe_id, 1)}><ArrowDown className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Remove from menu" onClick={() => remove(e.recipe_id)}><X className="h-4 w-4" /></Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy || (!!id && !dirty)} className="h-11 rounded-full px-6 font-semibold">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {id ? 'Save changes' : 'Save menu'}
        </Button>
        <Button variant="outline" onClick={addToList} disabled={ordered.length === 0} className="h-11 rounded-full px-5 font-semibold">
          <ShoppingBasket className="h-4 w-4" /> Add to shopping list
        </Button>
        {id && (
          <Button variant="outline" onClick={cook} disabled={busy || ordered.length === 0} className="h-11 rounded-full px-5 font-semibold">
            <ChefHat className="h-4 w-4" /> Cook this menu
          </Button>
        )}
        {id && (
          <Button variant="ghost" onClick={removeMenu} className="h-11 rounded-full px-5 text-destructive">
            <Trash2 className="h-4 w-4" /> Delete menu
          </Button>
        )}
      </div>

      {id ? (
        <MenuLinkSection menuId={id} dirty={dirty} />
      ) : (
        <p className="text-sm text-muted-foreground">Save the menu to make a link for it.</p>
      )}
    </div>
  )
}

function RecipePicker({ entries, onAdd, onClose }) {
  const [query, setQuery] = useState('')
  const recipes = usePickerRecipes(true)
  const shown = recipes ? pickableRecipes(recipes, entries, query).slice(0, 30) : []
  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-border bg-banner p-4">
      <div className="flex gap-2">
        <input autoFocus aria-label="Search recipes" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or course"
          className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring" />
        <Button variant="ghost" onClick={onClose} className="h-11 rounded-full px-4">Done</Button>
      </div>
      {!recipes ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading recipes…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No recipes match.</p>
      ) : (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {shown.map(r => (
            <li key={r.id}>
              <button type="button" onClick={() => onAdd(r)} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-accent">
                <span className="min-w-0 truncate text-[15px] font-medium">{r.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.course ?? ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// A link for people outside the app (docs/adr/0031): anyone with it sees this menu and its recipes, read-only,
// for 30 days. One link per menu; any member of the household can make or stop it.
function MenuLinkSection({ menuId, dirty }) {
  const { link, loading, busy, create, revoke } = useMenuLink(menuId)
  const address = link ? menuLinkAddress(window.location.origin, link.token) : ''

  async function make() {
    const message = await create()
    if (message) toast.error(message)
  }
  async function stop() {
    const message = await revoke()
    if (message) toast.error(message)
    else toast.success('Link stopped')
  }
  async function copy() {
    try { await navigator.clipboard.writeText(address); toast.success('Link copied') }
    catch { toast.error('Could not copy. Select the link and copy it.') }
  }

  return (
    <div className="flex flex-col gap-2 rounded-[18px] border border-border bg-banner p-5">
      <h2 className="flex items-center gap-1.5 text-[17px] font-bold"><Link2 className="h-4 w-4" aria-hidden="true" /> Share with a link</h2>
      <p className="text-[13px] text-muted-foreground">
        Anyone with the link can see this menu and its recipes, without an account. The page doesn&apos;t show your name,
        but if someone asks to join from it, your invitation email does. It works for 30 days and anyone in your household can stop it.
      </p>
      {dirty && <p className="text-[13px] text-muted-foreground">You have unsaved changes. The link shows the saved menu.</p>}
      {loading ? null : link ? (
        <>
          <div className="flex gap-2">
            <input readOnly aria-label="Menu link" value={address} onFocus={e => e.target.select()}
              className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm" />
            <Button onClick={copy} className="h-11 rounded-full px-4 font-semibold"><Copy className="h-4 w-4" /> Copy</Button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{linkExpiryText(link.expires_at)}</span>
            <Button variant="ghost" onClick={stop} disabled={busy} className="h-9 rounded-full px-4 text-destructive">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Stop this link
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button variant="outline" onClick={make} disabled={busy} className="h-11 rounded-full px-5 font-semibold">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Create link
          </Button>
        </div>
      )}
    </div>
  )
}
