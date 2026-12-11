import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, ExternalLink, FileText, ImagePlus, Minus, Trash2, Pencil, Plus, RotateCcw, Share2, Sun } from 'lucide-react'
import { useWakeLock } from '@/hooks/useWakeLock'
import { useCookDetection } from '@/hooks/useCookDetection'
import { useCookStats } from '@/hooks/useCookStats'
import { canAddCover, canChangeCover, coverPhotoPath, ownCoverFile } from '@/lib/recipeCover'
import { copyLabel, withOriginalFiles } from '@/lib/recipeEdit'
import { canOpenOriginalPdf } from '@/lib/recipeAccess'
import { shrinkTo } from '@/lib/photoShrink'
import { cookedLabel, householdCookedLabel } from '@/lib/cookDetection'
import FriendButton from '@/components/FriendButton'
import ReportRecipe from '@/components/ReportRecipe'
import SharePanel from '@/components/SharePanel'
import RecipeEditSheet, { updateNutrition } from '@/components/RecipeEditSheet'
import SwapProteinSection from '@/components/SwapProteinSection'
import RecipeComments from '@/components/RecipeComments'
import RecipePhotoStrip from '@/components/RecipePhotoStrip'
import { CookbookPagesView, CookbookSourceLine } from '@/components/CookbookSource'
import { useSwapsById } from '@/hooks/useRecipeSwaps'
import { applySwap, swapModesFor } from '@/lib/proteinSwap'
import { supabase } from '@/lib/supabase'
import { useRecipeIngredients } from '@/hooks/useRecipeIngredients'
import { useRecipeStepImages } from '@/hooks/useRecipeStepImages'
import { useAuth } from '@/context/AuthContext'
import { convertIngredientUnit, formatTemperatureText, unitOptionsFor, unitOptionValueFor } from '@/lib/units'
import { computeScaleFactorFromServings, computeScaleFactorFromIngredient, scaleIngredients, scaleStepText } from '@/lib/scaling'
import { RECIPE_TABLE_COLUMNS, formatRecipeCell } from '@/lib/recipeSort'
import { initialScaleState, servingsFromScale } from '@/lib/listServings'

// Amount ("2 tbsp") and name ("butter, softened") shown in two columns.
function ingredientParts(ingredient, unitPrefs) {
  const { quantity, unit } = convertIngredientUnit(ingredient.quantity, ingredient.unit, unitPrefs)
  const amount = [quantity != null ? String(quantity) : null, unit || null].filter(Boolean).join(' ')
  const name = ingredient.preparation ? `${ingredient.name}, ${ingredient.preparation}` : ingredient.name
  return { amount, name }
}

const segment = (active) =>
  `h-9 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
  }`

const fieldClass = 'h-11 rounded-xl border border-input bg-card px-3 text-base text-foreground'

// Scale-by-servings and scale-by-ingredient controls for the ingredients
// list below. Purely a view-time transform (see src/lib/scaling.js) —
// never writes anything back to the recipe or the shopping list.
function ScaleControls({ recipe, ingredients, scaleState, setScaleState, scaleFailed }) {
  const { mode, targetServings, ingredientId, targetQuantity, targetUnit } = scaleState
  const scalableIngredients = ingredients.filter(ing => ing.quantity != null)
  const selectedIngredient = scalableIngredients.find(ing => ing.id === ingredientId) ?? null

  function selectIngredient(id) {
    const ing = scalableIngredients.find(i => i.id === id)
    setScaleState({
      mode: 'ingredient',
      ingredientId: id,
      targetQuantity: ing?.quantity ?? '',
      targetUnit: unitOptionValueFor(ing?.unit),
    })
  }

  function stepServings(delta) {
    const current = Number(targetServings) || recipe.servings || 1
    setScaleState({ targetServings: Math.max(1, Math.round(current) + delta) })
  }

  const unitOptions = selectedIngredient ? unitOptionsFor(selectedIngredient.unit) : []
  const unitIsFixed = unitOptions.length <= 1
  const changed = mode === 'ingredient' || (mode === 'servings' && targetServings !== recipe.servings)

  return (
    <div className="flex flex-col gap-3.5 rounded-[22px] border border-border bg-banner p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold">Scale recipe</h2>
        <div className="flex items-center gap-2">
          {changed && (
            <button
              type="button"
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setScaleState(recipe.servings ? { mode: 'servings', targetServings: recipe.servings } : { mode: null })}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
          <div role="group" aria-label="Scale by" className="flex gap-1 rounded-full border border-border bg-card p-1">
            <button
              type="button"
              aria-pressed={mode === 'servings'}
              disabled={recipe.servings == null}
              className={`${segment(mode === 'servings')} disabled:opacity-50`}
              onClick={() => setScaleState({ mode: 'servings', targetServings: recipe.servings ?? '' })}
            >
              By servings
            </button>
            <button
              type="button"
              aria-pressed={mode === 'ingredient'}
              disabled={scalableIngredients.length === 0}
              className={`${segment(mode === 'ingredient')} disabled:opacity-50`}
              onClick={() => selectIngredient(scalableIngredients[0]?.id)}
            >
              By ingredient amount
            </button>
          </div>
        </div>
      </div>

      {mode === 'servings' && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" aria-label="Fewer servings" onClick={() => stepServings(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-input bg-card hover:bg-accent">
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[120px] text-center font-display text-2xl font-bold" aria-live="polite">
            {targetServings || '?'} serving{Number(targetServings) === 1 ? '' : 's'}
          </span>
          <button type="button" aria-label="More servings" onClick={() => stepServings(1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-input bg-card hover:bg-accent">
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="text-sm text-muted-foreground">
            The card is for {recipe.servings}. Amounts in the steps scale too.
          </span>
        </div>
      )}

      {mode === 'ingredient' && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">I have</span>
          <input
            type="number"
            min="0"
            step="any"
            aria-label="Amount you have"
            className={`${fieldClass} w-24`}
            value={targetQuantity}
            onChange={(e) => setScaleState({ targetQuantity: e.target.value === '' ? '' : Number(e.target.value) })}
          />
          {unitIsFixed ? (
            <span className="text-base">{targetUnit}</span>
          ) : (
            <select
              aria-label="Unit"
              className={fieldClass}
              value={targetUnit}
              onChange={(e) => setScaleState({ targetUnit: e.target.value })}
            >
              {unitOptions.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}
          <span className="text-muted-foreground">of</span>
          <select
            aria-label="Ingredient"
            className={`${fieldClass} flex-1 min-w-[10rem]`}
            value={ingredientId ?? ''}
            onChange={(e) => selectIngredient(e.target.value)}
          >
            {scalableIngredients.map(ing => (
              <option key={ing.id} value={ing.id}>{ing.name}</option>
            ))}
          </select>
        </div>
      )}

      {scaleFailed && (
        <p className="text-sm text-destructive">
          Enter a valid amount in a unit compatible with the recipe&apos;s (e.g. lb/kg, cups/mL, or the exact same unit).
        </p>
      )}
    </div>
  )
}

// "Photos from the page" (link recipes, docs/adr/0009): photos from the post whose
// step photos aren't tied to steps. Each opens full size in a new tab.
function PagePhotos({ paths }) {
  const [urls, setUrls] = useState([])
  const key = (paths ?? []).join('|')
  useEffect(() => {
    let cancelled = false
    setUrls([])
    if (!key) return undefined
    supabase.storage.from('recipe-pdfs').createSignedUrls(key.split('|'), 3600).then(({ data }) => {
      if (!cancelled) setUrls((data ?? []).map(d => d.signedUrl).filter(Boolean))
    })
    return () => { cancelled = true }
  }, [key])
  if (urls.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[22px] font-bold">Photos from the page</h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {urls.map((url, i) => (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="shrink-0" aria-label={`Open photo ${i + 1} of ${urls.length}`}>
            <img src={url} alt="" loading="lazy" className="h-36 w-auto rounded-[14px] object-cover sm:h-44" onError={(e) => { e.currentTarget.style.display = 'none' }} />
          </a>
        ))}
      </div>
    </section>
  )
}

// swap: { row, mode } when a protein swap is chosen — applied before any scaling.
// pick: this recipe's row in this week's list (scaling starts at its servings);
// onServings(servings) whenever the scale gives a serving count (the panel keeps it for the list).
function InstructionsView({ recipe, swap = null, pick = null, onServings, inList = false }) {
  const { unitPrefs } = useAuth()
  const { ingredients: originalIngredients, loading } = useRecipeIngredients(recipe.id)
  const originalSteps = recipe.steps ?? []
  const { stepImageUrls } = useRecipeStepImages(recipe.files_recipe_id ?? recipe.id, originalSteps.length, { allowGaps: Boolean(recipe.source_url) })
  const swapped = useMemo(
    () => applySwap({ ingredients: originalIngredients, steps: originalSteps, swap: swap?.row ?? null, mode: swap?.mode }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [originalIngredients, recipe.steps, swap?.row, swap?.mode]
  )
  const ingredients = swapped.ingredients
  const steps = swapped.steps ?? []
  // The step photos belong to the original steps; keep them only if the steps still line up.
  const showStepImages = steps === originalSteps || steps.length === originalSteps.length
  const [scaleState, setScaleStateRaw] = useState(() => initialScaleState(recipe, pick))

  // Reset any active scaling when the viewer switches to a different
  // recipe — a scale chosen for one recipe shouldn't silently carry over
  // and misrepresent another.
  useEffect(() => {
    setScaleStateRaw(initialScaleState(recipe, pick))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe.id, recipe.servings])

  function setScaleState(patch) {
    setScaleStateRaw(prev => ({ ...prev, ...patch }))
  }

  let scaleFactor = null
  if (scaleState.mode === 'servings') {
    scaleFactor = computeScaleFactorFromServings(scaleState.targetServings, recipe.servings)
  } else if (scaleState.mode === 'ingredient') {
    const scaledIngredient = ingredients.find(ing => ing.id === scaleState.ingredientId)
    scaleFactor = computeScaleFactorFromIngredient(scaledIngredient, scaleState.targetQuantity, scaleState.targetUnit)
  }
  const scaleFailed = scaleState.mode != null && scaleFactor == null
  const displayIngredients = scaleFactor != null ? scaleIngredients(ingredients, scaleFactor) : ingredients
  const listServings = servingsFromScale(recipe, scaleFactor)
  useEffect(() => { if (listServings != null) onServings?.(listServings) }, [listServings, onServings])

  return (
    <div className="flex flex-col gap-8">
      {!loading && ingredients.length > 0 && (
        <ScaleControls
          recipe={recipe}
          ingredients={ingredients}
          scaleState={scaleState}
          setScaleState={setScaleState}
          scaleFailed={scaleFailed}
        />
      )}
      {!loading && ingredients.length > 0 && recipe.servings != null && (
        <p className="-mt-5 text-[13px] text-muted-foreground">
          {inList ? "This is the amount in this week's list, for everyone in your household." : 'Add to this week uses this amount.'}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-[28px] font-bold">Ingredients</h2>
        {loading && <p className="text-sm text-muted-foreground">Loading ingredients…</p>}
        {!loading && ingredients.length === 0 && (
          <p className="text-sm text-muted-foreground">No ingredients recorded for this recipe.</p>
        )}
        {!loading && ingredients.length > 0 && (
          <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            {displayIngredients.map(ing => {
              const { amount, name } = ingredientParts(ing, unitPrefs)
              return (
                <li key={ing.id} className="flex gap-3 border-b border-border py-3 text-[15px]">
                  <span className="min-w-[72px] font-semibold text-primary-text">{amount}</span>
                  <span>
                    {name}
                    {ing.swap === 'added' && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[12px] font-semibold text-primary-text">swap</span>}
                    {ing.swap === 'halved' && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold text-muted-foreground">half</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-[28px] font-bold">Steps</h2>
        {steps.length === 0 && (
          <p className="text-sm text-muted-foreground">No instructions recorded for this recipe.</p>
        )}
        {steps.length > 0 && (
          <ol className="flex flex-col gap-5">
            {steps.map((step, i) => (
              <li key={i} className="flex flex-wrap items-start gap-5">
                {showStepImages && stepImageUrls[i] && (
                  <img
                    src={stepImageUrls[i]}
                    alt=""
                    className="aspect-video w-full object-cover rounded-[14px] sm:w-[200px] sm:flex-[0_0_200px]"
                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                  />
                )}
                <div className="flex min-w-0 flex-[1_1_260px] gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 font-bold text-primary-text" aria-hidden="true">
                    {i + 1}
                  </span>
                  <p className="mt-1 text-base leading-relaxed">
                    <span className="sr-only">Step {i + 1}: </span>
                    {formatTemperatureText(scaleStepText(step, scaleFactor, unitPrefs), unitPrefs.temperature_unit)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {recipe.source_url && <PagePhotos paths={recipe.page_images} />}
    </div>
  )
}

function PdfView({ recipe }) {
  const [url, setUrl] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setUrl(null)
    setError(null)

    supabase.storage
      .from('recipe-pdfs')
      .createSignedUrl(recipe.storage_path, 60)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          console.error('Signed URL error:', error)
          setError(`Could not load PDF preview: ${error.message ?? 'unknown error'}`)
          return
        }
        setUrl(data.signedUrl)
      })

    return () => { cancelled = true }
  }, [recipe])

  return (
    <div className="flex flex-col">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!error && !url && <p className="text-sm text-muted-foreground">Loading preview…</p>}
      {url && (
        <iframe
          src={url}
          className="h-[75vh] w-full rounded-[18px] border border-border bg-card"
          title={recipe.name ?? recipe.filename}
        />
      )}
    </div>
  )
}

const NUTRITION = [
  { key: 'calories_kcal', label: 'kcal', bare: true },
  { key: 'protein_g', label: 'protein' },
  { key: 'fat_g', label: 'fat' },
  { key: 'fibre_g', label: 'fibre' },
]

function NutritionCard({ recipe, swapped = false }) {
  const cells = NUTRITION.map(n => {
    const column = RECIPE_TABLE_COLUMNS.find(c => c.key === n.key)
    const cell = formatRecipeCell(recipe, column)
    // "780 kcal" → "780"; the unit is the label underneath.
    const text = n.bare && !cell.empty ? cell.text.replace(/\s*kcal$/, '') : cell.text
    return { ...n, ...cell, text }
  })
  if (cells.every(c => c.empty)) return null
  const anyEstimated = cells.some(c => c.estimated)

  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-border bg-card p-5">
      <h2 className="font-sans text-[15px] font-semibold">Nutrition per serving</h2>
      <div className="grid grid-cols-4 gap-3">
        {cells.map(c => (
          <div key={c.key}>
            <p className={`font-display text-[22px] font-bold ${c.empty ? 'text-muted-foreground' : ''}`}>{c.text}</p>
            <p className="text-[13px] text-muted-foreground">{c.label}</p>
          </div>
        ))}
      </div>
      {anyEstimated && (
        <p className="text-[13px] text-muted-foreground">~ estimated from the ingredients; the card didn&apos;t print it.</p>
      )}
      {swapped && <p className="text-[13px] text-muted-foreground">For the original recipe, without the protein swap.</p>}
    </div>
  )
}

// Signed URL for the cover and the uploader's name, fetched here so the
// detail page doesn't depend on what the gallery happened to load.
function useRecipeExtras(recipe) {
  const [coverUrl, setCoverUrl] = useState(null)
  const [uploader, setUploader] = useState(null)

  useEffect(() => {
    let cancelled = false
    setCoverUrl(null)
    setUploader(null)
    if (recipe.cover_path) {
      supabase.storage.from('recipe-pdfs').createSignedUrl(recipe.cover_path, 3600)
        .then(({ data }) => { if (!cancelled && data?.signedUrl) setCoverUrl(data.signedUrl) })
    }
    if (recipe.uploaded_by) {
      supabase.from('profiles').select('display_name').eq('id', recipe.uploaded_by).maybeSingle()
        .then(({ data }) => { if (!cancelled && data?.display_name) setUploader(data.display_name) })
    }
    return () => { cancelled = true }
  }, [recipe.id, recipe.cover_path, recipe.uploaded_by])

  return { coverUrl, setCoverUrl, uploader }
}

// The uploader adds a cover photo when the recipe has none — e.g. a link recipe whose site
// refused our server the photo (Serious Eats) — and can change or remove it later. Shrunk to
// 1600 px JPEG without metadata. A replaced or removed file in the uploader's own covers folder is
// deleted from storage afterwards.
async function deleteOldCover(oldPath, userId) {
  if (ownCoverFile(oldPath, userId)) await supabase.storage.from('recipe-pdfs').remove([oldPath])
}

function AddCoverButton({ recipe, userId, oldPath = null, label = 'Add cover photo', onAdded }) {
  const [busy, setBusy] = useState(false)
  async function onPick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const blob = await shrinkTo(new Uint8Array(await file.arrayBuffer()), 1600)
      const path = coverPhotoPath(userId, crypto.randomUUID())
      const { error: upErr } = await supabase.storage.from('recipe-pdfs').upload(path, blob, { contentType: 'image/jpeg' })
      if (upErr) throw upErr
      const { error: setErr } = await supabase.rpc('set_recipe_cover', { p_recipe: recipe.id, p_path: path })
      if (setErr) throw setErr
      if (oldPath) await deleteOldCover(oldPath, userId).catch(() => {})
      const { data } = await supabase.storage.from('recipe-pdfs').createSignedUrl(path, 3600)
      onAdded(path, data?.signedUrl ?? null)
      toast.success(oldPath ? 'Cover photo changed' : 'Cover photo added')
    } catch (err) {
      const msg = String(err?.message ?? err)
      toast.error(/unsupported/.test(msg) ? "This browser can't open that photo. Try a JPG, or Safari for HEIC." : "Couldn't save the cover photo. Please try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-background/90 px-4 text-sm font-semibold shadow-sm hover:text-primary-text ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      <ImagePlus className="h-4 w-4" aria-hidden="true" />
      {busy ? 'Saving…' : label}
      <input type="file" accept="image/*" className="sr-only" onChange={onPick} disabled={busy} />
    </label>
  )
}

function RemoveCoverButton({ recipe, userId, oldPath, onRemoved }) {
  const [busy, setBusy] = useState(false)
  async function remove() {
    if (!window.confirm('Remove the cover photo?')) return
    setBusy(true)
    const { error } = await supabase.rpc('remove_recipe_cover', { p_recipe: recipe.id })
    if (error) { setBusy(false); toast.error("Couldn't remove the cover photo. Please try again."); return }
    await deleteOldCover(oldPath, userId).catch(() => {})
    setBusy(false)
    onRemoved()
    toast.success('Cover photo removed')
  }
  return (
    <button type="button" onClick={remove} disabled={busy}
      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-background/90 px-4 text-sm font-semibold shadow-sm hover:text-destructive disabled:opacity-60">
      <Trash2 className="h-4 w-4" aria-hidden="true" />
      {busy ? 'Removing…' : 'Remove'}
    </button>
  )
}

// "Keep screen on" while cooking (4 Dec 2026): the browser's Screen Wake Lock, off by default,
// released when you leave the recipe. Hidden where the browser can't do it.
function KeepScreenOn({ wakeLock }) {
  const { supported, on, setOn } = wakeLock
  if (!supported) return null
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setOn(v => !v)}
      className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
        on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'
      }`}
    >
      <Sun className="h-4 w-4" aria-hidden="true" /> {on ? 'Screen stays on' : 'Keep screen on'}
    </button>
  )
}

// Full-page recipe view inside the Recipes tab: cover, facts, nutrition and
// the add-to-week button on the left; Instructions (scaling, ingredients,
// steps) or the original PDF on the right. Columns stack on narrow screens.
// pick: this recipe's selection in this week's list (with swap_id / swap_mode), if any.
// note: a line under the title (e.g. how this week's recipes saved it).
// An edited copy (ADR 0015) has no files of its own: load its original (name and file paths)
// and show the original's PDF, cover, pages and step photos.
function useOriginalRecipe(recipe) {
  const [original, setOriginal] = useState(null)
  useEffect(() => {
    setOriginal(null)
    if (!recipe.is_copy || !recipe.copied_from) return undefined
    let live = true
    supabase.from('recipes').select('id, name, storage_path, cover_path, page_photos, page_images')
      .eq('id', recipe.copied_from).maybeSingle()
      .then(({ data }) => { if (live) setOriginal(data ?? null) })
    return () => { live = false }
  }, [recipe.id, recipe.is_copy, recipe.copied_from])
  return original
}

export default function RecipePreviewPanel(props) {
  const original = useOriginalRecipe(props.recipe)
  const recipe = useMemo(() => withOriginalFiles(props.recipe, original), [props.recipe, original])
  return <RecipeView {...props} recipe={recipe} original={original} />
}

function RecipeView({ recipe, original, onClose, inList = false, onToggle, pick = null, onSetSwap, onAddWithSwap, onSetServings, note = null, onEdited }) {
  const [tab, setTab] = useState('instructions')
  const { session: viewSession, adminMode: viewerAdminMode } = useAuth()
  // The original PDF is for its uploader and admins only (ADR 0017); others see the extracted recipe.
  const canSeePdf = canOpenOriginalPdf(recipe, viewSession?.user?.id, viewerAdminMode)
  const swapModes = recipe.status === 'ready' ? swapModesFor(recipe) : null
  const pickChoice = useMemo(
    () => (pick?.swap_id ? { mode: pick.swap_mode, swapId: pick.swap_id } : { mode: 'original', swapId: null }),
    [pick?.swap_id, pick?.swap_mode]
  )
  const [choice, setChoice] = useState(pickChoice)
  const [rowsById, setRowsById] = useState({})
  // The household's saved swap wins whenever it changes (another member may have changed it).
  useEffect(() => { if (inList) setChoice(pickChoice) }, [inList, pickChoice])
  const fetched = useSwapsById(choice.swapId && !rowsById[choice.swapId] ? [choice.swapId] : [])
  const swapRow = choice.mode !== 'original' && choice.swapId ? (rowsById[choice.swapId] ?? fetched[choice.swapId] ?? null) : null
  const activeSwap = swapRow ? { row: swapRow, mode: choice.mode } : null

  const handleSwapChange = useCallback((next, row) => {
    if (row) setRowsById(prev => ({ ...prev, [row.id]: row }))
    setChoice(next)
    if (!inList || !onSetSwap) return
    if (next.mode === 'original') onSetSwap(recipe.id, null, null)
    else if (next.swapId) onSetSwap(recipe.id, next.swapId, next.mode)
  }, [inList, onSetSwap, recipe.id])

  // Servings from "Scale recipe": saved to the list for a recipe in it, used when adding otherwise.
  const [servings, setServings] = useState(pick?.servings ?? null)
  const pickServings = pick?.servings
  const handleServings = useCallback((next) => {
    setServings(next)
    if (inList && onSetServings && next !== pickServings) onSetServings(recipe.id, next)
  }, [inList, onSetServings, pickServings, recipe.id])

  function handleToggle() {
    if (!inList && onAddWithSwap) onAddWithSwap(recipe, activeSwap ? swapRow.id : null, choice.mode, servings)
    else onToggle(recipe)
  }
  const [sharing, setSharing] = useState(false)
  // Editing (ADR 0015): the uploader changes name, ingredients and times.
  const [editing, setEditing] = useState(false)
  // Keep screen on (owned here so cook detection can see it), and silent cook detection
  // (ADR 0014): records a possible cook when the page is used for cooking; nothing is shown.
  const wakeLock = useWakeLock()
  useCookDetection(recipe.id, { wakeLockOn: wakeLock.on, inThisWeek: inList, enabled: recipe.status === 'ready' })
  const { coverUrl, setCoverUrl, uploader } = useRecipeExtras(recipe)
  const { session } = useAuth()
  // The cover as changed on this page: undefined until then, then the new path, or null once removed.
  const [coverOverride, setCoverOverride] = useState(undefined)
  useEffect(() => { setCoverOverride(undefined) }, [recipe.id])
  const coverRecipe = coverOverride === undefined ? recipe : { ...recipe, cover_path: coverOverride }
  const showAddCover = canAddCover(coverRecipe, session?.user?.id)
  const showChangeCover = canChangeCover(coverRecipe, session?.user?.id)
  // "Cooked 14 times · by 6 people · ★ 4.3 (9 ratings)" and "You've cooked this 3 times" (ADR 0014).
  const cookStats = useCookStats([recipe.id])[recipe.id]
  const cooked = cookedLabel(cookStats)
  const householdCooked = householdCookedLabel(cookStats?.household_cooks)
  const name = recipe.name ?? recipe.filename
  // Link recipes (docs/adr/0009): the site they came from, e.g. "budgetbytes.com".
  let sourceHost = null
  try { sourceHost = recipe.source_url ? new URL(recipe.source_url).hostname.replace(/^www\./, '') : null } catch { /* no host */ }

  useEffect(() => { setTab('instructions') }, [recipe.id])

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const eyebrow = [recipe.cuisine, recipe.protein_source].filter(Boolean).join(' · ')
  const facts = [
    recipe.prep_time_minutes != null && `Prep ${recipe.prep_time_minutes} min`,
    recipe.cook_time_minutes != null && `Cook ${recipe.cook_time_minutes} min`,
    recipe.servings != null && `Serves ${recipe.servings}`,
    recipe.difficulty,
  ].filter(Boolean)

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-7 px-4 py-6 lg:px-6 lg:py-8">
      <button
        type="button"
        onClick={onClose}
        className="inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-semibold hover:text-primary-text transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All recipes
      </button>

      <div className="flex flex-wrap items-start gap-10">
        <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-5">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-muted">
            {coverUrl ? (
              <>
                <img src={coverUrl} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                {showChangeCover && (
                  <div className="absolute bottom-3 right-3 flex gap-2">
                    <AddCoverButton
                      recipe={recipe}
                      userId={session.user.id}
                      oldPath={coverRecipe.cover_path}
                      label="Change photo"
                      onAdded={(path, url) => { setCoverOverride(path); if (url) setCoverUrl(url) }}
                    />
                    <RemoveCoverButton
                      recipe={recipe}
                      userId={session.user.id}
                      oldPath={coverRecipe.cover_path}
                      onRemoved={() => { setCoverOverride(null); setCoverUrl(null) }}
                    />
                  </div>
                )}
              </>
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center gap-4">
                <FileText className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                {showAddCover && (
                  <AddCoverButton
                    recipe={recipe}
                    userId={session.user.id}
                    onAdded={(path, url) => { setCoverOverride(path); if (url) setCoverUrl(url) }}
                  />
                )}
              </span>
            )}
          </div>
          {/* Food map photos of this dish; an edited copy shows its original's (ADR 0015). */}
          <RecipePhotoStrip recipeId={recipe.is_copy && recipe.copied_from ? recipe.copied_from : recipe.id} />
          <div className="flex flex-col gap-2">
            {eyebrow && <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-secondary">{eyebrow}</p>}
            <h1 className="text-[32px] sm:text-[40px] font-bold leading-[1.05] tracking-[-0.01em]">{name}</h1>
            {(uploader || sourceHost) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <p className="text-[15px] text-muted-foreground">
                  {[sourceHost ? `From ${sourceHost}` : null, uploader ? `added by ${uploader}` : null].filter(Boolean).join(' · ').replace(/^added/, 'Added')}
                </p>
                {/* Friend request to whoever added it (hidden on your own recipes). */}
                {uploader && <FriendButton userId={recipe.uploaded_by} />}
              </div>
            )}
            <ReportRecipe recipe={recipe} onReported={onClose} />
            {(cooked || householdCooked) && (
              <p className="text-[15px] text-muted-foreground">
                {[cooked, householdCooked].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {note && (
            <p className="self-start rounded-full bg-primary/15 px-3 py-1.5 text-sm font-semibold text-primary-text">{note}</p>
          )}
          {copyLabel(recipe, original, session?.user?.id) && (
            <p className="self-start rounded-full bg-secondary/15 px-3 py-1.5 text-sm font-semibold text-secondary">{copyLabel(recipe, original, session?.user?.id)}</p>
          )}
          {facts.length > 0 && (
            <div className="flex flex-wrap gap-2 text-sm">
              {facts.map(f => (
                <span key={f} className="rounded-full border border-border bg-card px-3 py-2">{f}</span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2.5">
            {onToggle && (
              <button
                type="button"
                aria-pressed={inList}
                onClick={handleToggle}
                className={`flex h-[52px] flex-[1_1_auto] items-center justify-center gap-2 whitespace-nowrap rounded-[14px] px-5 text-base font-bold transition-opacity hover:opacity-90 ${
                  inList ? 'bg-secondary text-secondary-foreground' : 'bg-primary text-primary-foreground'
                }`}
              >
                {inList ? <><Check className="h-5 w-5" aria-hidden="true" />In this week&apos;s list</> : <><Plus className="h-5 w-5" aria-hidden="true" />Add to this week</>}
              </button>
            )}
            {recipe.status === 'ready' && (
              <button
                type="button"
                aria-expanded={sharing}
                onClick={() => setSharing(s => !s)}
                className="flex h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-[14px] border border-input bg-card px-5 text-base font-semibold hover:bg-accent transition-colors"
              >
                <Share2 className="h-5 w-5" aria-hidden="true" /> Share
              </button>
            )}
            {recipe.status === 'ready' && session?.user?.id && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-[14px] border border-input bg-card px-5 text-base font-semibold hover:bg-accent transition-colors"
              >
                <Pencil className="h-5 w-5" aria-hidden="true" /> Edit
              </button>
            )}
          </div>
          {sharing && <SharePanel recipe={recipe} onClose={() => setSharing(false)} />}
          <RecipeEditSheet open={editing} recipe={recipe} onClose={() => setEditing(false)} onSaved={(id, changed) => {
            setEditing(false)
            onEdited?.(id)
            if (changed) updateNutrition(id).then(ok => { if (ok) onEdited?.(id) })
          }} />
          {swapModes && (
            <SwapProteinSection recipe={recipe} modes={swapModes} choice={choice} onChange={handleSwapChange} inList={inList} />
          )}
          <NutritionCard recipe={recipe} swapped={activeSwap != null} />
        </section>

        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Recipe" className="flex gap-1 self-start rounded-full border border-border bg-card p-1">
            <button role="tab" type="button" aria-selected={tab === 'instructions'} className={segment(tab === 'instructions')} onClick={() => setTab('instructions')}>
              Instructions
            </button>
            {canSeePdf && (
              <button role="tab" type="button" aria-selected={tab === 'pdf'} className={segment(tab === 'pdf')} onClick={() => setTab('pdf')}>
                Original PDF
              </button>
            )}
            {recipe.page_photos?.length > 0 && (
              <button role="tab" type="button" aria-selected={tab === 'pages'} className={segment(tab === 'pages')} onClick={() => setTab('pages')}>
                Cookbook pages
              </button>
            )}
          </div>
          <KeepScreenOn wakeLock={wakeLock} />
          </div>
          {recipe.page_photos?.length > 0 && <CookbookSourceLine recipe={recipe} />}
          {recipe.source_url && (
            <a
              href={recipe.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="-mt-2 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-primary-text underline underline-offset-2"
            >
              Original page on {sourceHost} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          {tab === 'pdf' && canSeePdf ? <PdfView recipe={recipe} />
            : tab === 'pages' && recipe.page_photos?.length > 0 ? <CookbookPagesView paths={recipe.page_photos} />
              : <InstructionsView recipe={recipe} swap={activeSwap} pick={pick} onServings={handleServings} inList={inList} />}
          <RecipeComments recipe={recipe} />
        </section>
      </div>
    </div>
  )
}
