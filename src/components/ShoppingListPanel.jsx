import { useEffect, useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarCheck, Check, FileText, Loader2, X, RotateCcw, Minus, Plus, Copy, Trash2, Scale, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { supabase } from '@/lib/supabase'
import { saveWeekRecipes } from '@/hooks/useWeekRecipes'
import { useAuth } from '@/context/AuthContext'
import { mergeIngredients, groupSameIngredient, shoppingName } from '@/lib/ingredientMerge'
import { matchSummary } from '@/lib/ingredientMappings'
import { useIngredientMappings } from '@/hooks/useIngredientMappings'
import { recipeDiet, swapIngredientsMap, swapLabel } from '@/lib/proteinSwap'
import { useSwapsById } from '@/hooks/useRecipeSwaps'
import { groupByAisle, remindersLines } from '@/lib/aisles'
import { toggleRecipe, pruneFilter, itemsForRecipes, shareOfBuyQty } from '@/lib/shoppingFilter'
import { computeScaleFactorFromIngredient } from '@/lib/scaling'
import { unitOptionsFor, unitOptionValueFor } from '@/lib/units'
import { measureText, measureParts } from '@/lib/fractions'
import { toast } from 'sonner'

function formatQty(qty) {
  if (qty === null || qty === undefined) return null
  return parseFloat(qty.toFixed(2))
}

// Amount and unit as text: cups, teaspoons and tablespoons as fractions (1½ cup), the rest as decimals.
function qtyWithUnit(qty, unit) {
  return measureText(qty, unit, String(formatQty(qty)))
}

// Just the amount ("1½"), for the stepper where the unit is shown elsewhere.
function qtyAmount(qty, unit) {
  return measureParts(qty, unit, String(formatQty(qty))).amount
}

function formatServings(servings) {
  const rounded = Math.round(servings * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

// Inline "scale by ingredient amount" control for a single recipe row in
// the shopping list — an alternate way to set that recipe's effective
// servings, alongside the +/- stepper. Computes a scale factor the same
// way the recipe preview panel does (src/lib/scaling.js) and converts it
// to an equivalent servings count via the recipe's own base servings, so
// it feeds the exact same scaling/merging math the stepper already drives.
function IngredientScaleControl({ ingredients, baseServings, onApply }) {
  const [open, setOpen] = useState(false)
  const [ingredientId, setIngredientId] = useState(null)
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')

  const scalable = ingredients.filter(ing => ing.quantity != null)
  const selected = scalable.find(ing => ing.id === ingredientId) ?? null
  const unitOptions = selected ? unitOptionsFor(selected.unit) : []
  const unitIsFixed = unitOptions.length <= 1

  if (scalable.length === 0) return null

  function openForm() {
    const first = scalable[0]
    setIngredientId(first.id)
    setQuantity(first.quantity)
    setUnit(unitOptionValueFor(first.unit))
    setOpen(true)
  }

  function selectIngredient(id) {
    const ing = scalable.find(i => i.id === id)
    setIngredientId(id)
    setQuantity(ing?.quantity ?? '')
    setUnit(unitOptionValueFor(ing?.unit))
  }

  function apply() {
    const factor = computeScaleFactorFromIngredient(selected, quantity, unit)
    if (factor == null) {
      toast.error("Can't compare those units — try a compatible one (e.g. lb/kg, cups/mL) or the recipe's own unit.")
      return
    }
    onApply(factor * baseServings)
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        className="flex min-h-11 items-center gap-1 text-sm font-semibold hover:text-primary-text transition-colors"
        onClick={openForm}
      >
        <Scale className="h-3.5 w-3.5" />
        Scale by ingredient
      </button>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Input
        type="number"
        min="0"
        step="any"
        className="h-9 w-16 text-sm"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
      />
      {unitIsFixed ? (
        <span className="text-xs">{unit}</span>
      ) : (
        <select
          className="h-9 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
        >
          {unitOptions.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      )}
      <select
        className="h-9 max-w-[8rem] rounded-lg border border-input bg-card px-2 text-sm text-foreground"
        value={ingredientId ?? ''}
        onChange={(e) => selectIngredient(e.target.value)}
      >
        {scalable.map(ing => (
          <option key={ing.id} value={ing.id}>{ing.name}</option>
        ))}
      </select>
      <Button type="button" size="sm" className="h-9 rounded-full px-3" onClick={apply}>
        Apply
      </Button>
      <button type="button" aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground" onClick={() => setOpen(false)}>
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

// Saves the list's recipes (servings and swaps included) as this week's recipes, for the
// household; sending to AH does the same by itself.
function SaveWeekButton() {
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  async function save() {
    setBusy(true)
    const { count, message } = await saveWeekRecipes()
    setBusy(false)
    if (message) toast.error(message)
    else toast.success(`Saved ${count} recipe${count === 1 ? '' : 's'} as this week's recipes.`, {
      action: { label: 'Open', onClick: () => navigate('/recipes', { state: { tab: 'week' } }) },
    })
  }
  return (
    <Button type="button" variant="outline" onClick={save} disabled={busy} className="h-10 self-start rounded-full px-4 font-semibold">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />} Save as this week&apos;s recipes
    </Button>
  )
}

export default function ShoppingListPanel({ shoppingList }) {
  // Shopping list lines follow the same volume / mass preference as the recipe view.
  const { unitPrefs } = useAuth()
  const navigate = useNavigate()
  const ingredientMappings = useIngredientMappings()
  const {
    recipeSelections,
    adjustedItems,
    removeRecipe,
    setServings,
    setAdjustedQty,
    clearChecked,
  } = shoppingList

  const [recipes, setRecipes] = useState([])
  const [ingredientsMap, setIngredientsMap] = useState({})
  const [editingKey, setEditingKey] = useState(null)
  const [coverUrls, setCoverUrls] = useState({})
  const [pickedIds, setPickedIds] = useState([])   // recipes the list is filtered to; none = the whole list

  useEffect(() => {
    const ids = recipeSelections.map(r => r.recipe_id)
    if (ids.length === 0) {
      setRecipes([])
      setIngredientsMap({})
      return
    }

    Promise.all([
      supabase.from('recipes').select('id, name, servings, cover_path, protein_source, diet').in('id', ids),
      supabase.from('ingredients').select('*').in('recipe_id', ids),
    ]).then(([{ data: recipeData }, { data: ingData }]) => {
      setRecipes(recipeData ?? [])
      const coverPaths = [...new Set((recipeData ?? []).map(r => r.cover_path).filter(Boolean))]
      if (coverPaths.length > 0) {
        supabase.storage.from('recipe-pdfs').createSignedUrls(coverPaths, 3600).then(({ data: signed }) => {
          const map = {}
          for (const entry of signed ?? []) if (entry.signedUrl) map[entry.path] = entry.signedUrl
          setCoverUrls(map)
        })
      }
      const map = {}
      for (const ing of ingData ?? []) {
        if (!map[ing.recipe_id]) map[ing.recipe_id] = []
        map[ing.recipe_id].push(ing)
      }
      setIngredientsMap(map)
    })
  }, [recipeSelections])

  const recipesMap = useMemo(
    () => Object.fromEntries(recipes.map(r => [r.id, r])),
    [recipes]
  )

  const swapsById = useSwapsById(recipeSelections.map(r => r.swap_id))
  const swappedIngredientsMap = useMemo(
    () => swapIngredientsMap(recipeSelections, ingredientsMap, swapsById, Object.fromEntries(Object.entries(recipesMap).map(([id, r]) => [id, recipeDiet(r)]))),
    [recipeSelections, ingredientsMap, swapsById, recipesMap]
  )

  const mergedItems = useMemo(
    () => mergeIngredients(recipeSelections, swappedIngredientsMap, recipesMap, unitPrefs),
    [recipeSelections, swappedIngredientsMap, recipesMap, unitPrefs]
  )

  const filterIds = useMemo(
    () => pruneFilter(pickedIds, recipeSelections.map(r => r.recipe_id)),
    [pickedIds, recipeSelections]
  )
  const filtering = filterIds.length > 0
  const shownItems = useMemo(() => itemsForRecipes(mergedItems, filterIds), [mergedItems, filterIds])

  const adjustedMap = useMemo(
    () => new Map(adjustedItems.map(a => [a.key, a.buy_qty])),
    [adjustedItems]
  )

  // The whole line's amount, also for a filtered line (whose computedQty is the picked recipes' share).
  const fullQtyOf = (item) => (item.filtered ? item.fullQty : item.computedQty)

  function getBuyQty(item) {
    const full = fullQtyOf(item)
    let buy = full
    if (adjustedMap.has(item.key)) {
      const stored = adjustedMap.get(item.key)
      buy = full !== null && stored > full ? full : stored
    }
    return shareOfBuyQty(buy, item)
  }

  function isChecked(item) {
    return getBuyQty(item) === 0
  }

  const sortedItems = useMemo(() => {
    const unchecked = shownItems.filter(item => !isChecked(item))
    const checked = shownItems.filter(item => isChecked(item))
    return [...unchecked, ...checked]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownItems, adjustedMap])

  const hasChecked = adjustedItems.some(a => a.buy_qty === 0)

  function handleCheckToggle(item) {
    if (isChecked(item)) {
      setAdjustedQty(item.key, fullQtyOf(item), fullQtyOf(item))
    } else {
      setAdjustedQty(item.key, 0, fullQtyOf(item))
      setEditingKey(null)
    }
  }

  function handleQtyStep(item, delta) {
    const current = getBuyQty(item) ?? 0
    const next = Math.max(0, current + delta)
    setAdjustedQty(item.key, next, item.computedQty)
    if (next === 0) setEditingKey(null)
  }

  function handleCopyForReminders() {
    // Same layout as the list on screen: an aisle heading, then that aisle's items.
    const lines = remindersLines(sortedItems.filter(item => !isChecked(item)), item => {
      const qty = getBuyQty(item)
      const name = shoppingName(item.name)
      if (qty === null) return name
      return `${name} (${qtyWithUnit(qty, item.unit)})`
    })

    navigator.clipboard
      .writeText(lines.join('\n'))
      .then(() => toast.success('Copied to clipboard'))
      .catch(() => toast.error('Could not copy to clipboard'))
  }

  // One line per ingredient (7 Dec 2026): amounts that can't be added up ("0.5 lb" of chicken
  // breast and "2" spiced breasts) are shown together; the line is listed once, at its first
  // member still to buy, and ticking it ticks every member.
  const sameIngredient = new Map(
    groupSameIngredient(shownItems).filter(g => g.items.length > 1).flatMap(g => g.items.map(it => [it.key, g]))
  )
  const isHiddenMember = (item) => {
    const g = sameIngredient.get(item.key)
    return Boolean(g) && g.items.find(m => !isChecked(m))?.key !== item.key
  }
  const groupedItems = groupByAisle(sortedItems.filter(item => !isChecked(item) && !isHiddenMember(item)))
  const checkedItems = sortedItems.filter(item => isChecked(item))
  const openCount = sortedItems.length - checkedItems.length
  // "3 of 12 matched": items still to buy that the AH order sends as products (or skips
  // as always at home); the rest go to AH as text. Only for households with AH set up.
  const matches = ingredientMappings.available
    ? matchSummary(mergedItems.filter(item => !isChecked(item)), ingredientMappings.mappings)
    : null

  const chip = 'flex h-9 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors'
  const chipOn = 'border-secondary bg-secondary text-secondary-foreground'
  const chipOff = 'border-input bg-card text-foreground hover:bg-accent'
  const mini = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-input bg-card text-foreground hover:bg-accent transition-colors'

  function renderRecipe({ recipe_id, servings, swap_id, swap_mode }) {
    const swap = swap_id ? swapsById[swap_id] : null
    const recipe = recipesMap[recipe_id]
    const dbServings = recipe?.servings ?? null
    const baseServings = dbServings ?? servings
    const isChanged = dbServings !== null && servings !== dbServings
    const name = recipe?.name ?? '…'

    return (
      <article key={recipe_id} className="flex flex-col gap-3 rounded-[18px] border border-border bg-card p-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`Open ${name}`}
            className="flex min-w-0 flex-1 items-center gap-3 text-left hover:opacity-90"
            onClick={() => navigate('/recipes', { state: { openRecipeId: recipe_id } })}
          >
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
              {recipe?.cover_path && coverUrls[recipe.cover_path] ? (
                <img src={coverUrls[recipe.cover_path]} alt="" className="h-full w-full object-cover" />
              ) : (
                <FileText className="h-5 w-5 text-muted-foreground" />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-base font-semibold leading-snug">{name}</span>
              {swap && (
                <span className="text-[13px] text-muted-foreground">
                  {swapLabel(swap.direction, swap_mode, recipeDiet(recipe)) ?? 'Swapped'}: {swap.title}
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            aria-label={`Remove ${name} from this week`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-destructive transition-colors"
            onClick={() => removeRecipe(recipe_id)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className={mini} aria-label={`Fewer servings of ${name}`} onClick={() => setServings(recipe_id, servings - 1)}>
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[92px] text-center font-semibold tabular-nums" aria-live="polite">
            {formatServings(servings)} {Number(servings) === 1 ? 'serving' : 'servings'}
          </span>
          <button type="button" className={mini} aria-label={`More servings of ${name}`} onClick={() => setServings(recipe_id, servings + 1)}>
            <Plus className="h-4 w-4" />
          </button>
          {isChanged && (
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setServings(recipe_id, baseServings)}
              title={`Reset to ${dbServings}`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Card: {dbServings}
            </button>
          )}
          <div className="ml-auto">
            <IngredientScaleControl
              ingredients={ingredientsMap[recipe_id] ?? []}
              baseServings={baseServings}
              onApply={(newServings) => setServings(recipe_id, newServings)}
            />
          </div>
        </div>
      </article>
    )
  }

  function renderSameIngredient(group) {
    const members = group.items.filter(m => !isChecked(m))
    const amount = members
      .filter(m => m.computedQty !== null)
      .map(m => qtyWithUnit(getBuyQty(m), m.unit))
      .join(' + ')
    const recipes = [...new Set(members.flatMap(m => m.contributions.map(c => c.recipeName)))]
    return (
      <div key={`same:${group.key}`} className="flex items-center gap-3.5 border-t border-border py-2.5">
        <button
          type="button"
          aria-pressed="false"
          aria-label={`Already have ${group.name}`}
          onClick={() => { members.forEach(m => setAdjustedQty(m.key, 0, fullQtyOf(m))); setEditingKey(null) }}
          className="h-7 w-7 shrink-0 rounded-lg border-2 border-input hover:border-secondary transition-colors"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-medium">{shoppingName(group.name)}</span>
          <span className="truncate text-[13px] text-muted-foreground">for {recipes.join(', ')}</span>
        </div>
        {amount && <span className="shrink-0 text-right font-semibold text-primary-text tabular-nums">{amount}</span>}
      </div>
    )
  }

  function renderItem(item) {
    const sameGroup = sameIngredient.get(item.key)
    if (sameGroup && !isChecked(item)) return renderSameIngredient(sameGroup)
    const buyQty = getBuyQty(item)
    const checked = isChecked(item)
    const isEditing = editingKey === item.key
    // Only what to buy: preparation notes ("rinsed and drained", "grated") stay on the recipe.
    const label = shoppingName(item.name)
    const qtyText = item.computedQty !== null ? qtyWithUnit(buyQty, item.unit) : null

    if (checked) {
      return (
        <div key={item.key} className="flex items-center gap-3.5 border-t border-border py-2">
          <button
            type="button"
            aria-pressed="true"
            aria-label={`Need ${label} after all`}
            onClick={() => handleCheckToggle(item)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-secondary bg-secondary text-secondary-foreground"
          >
            <Check className="h-4 w-4" />
          </button>
          <span className="flex-1 text-[15px] text-muted-foreground line-through">{label}</span>
          {item.computedQty !== null && (
            <span className="text-sm text-muted-foreground tabular-nums">
              {qtyWithUnit(item.computedQty, item.unit)}
            </span>
          )}
        </div>
      )
    }

    return (
      <div key={item.key} className="flex items-center gap-3.5 border-t border-border py-2.5">
        <button
          type="button"
          aria-pressed="false"
          aria-label={`Already have ${label}`}
          onClick={() => handleCheckToggle(item)}
          className="h-7 w-7 shrink-0 rounded-lg border-2 border-input hover:border-secondary transition-colors"
        />

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-medium">{label}</span>
          <span className="truncate text-[13px] text-muted-foreground">
            for {[...new Set(item.contributions.map(c => c.recipeName))].join(', ')}
          </span>
        </div>

        {qtyText && (
          isEditing ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <button type="button" className={mini} aria-label={`Less ${item.name}`} onClick={() => handleQtyStep(item, -1)}>
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-10 text-center font-semibold text-primary-text tabular-nums">{qtyAmount(buyQty, item.unit)}</span>
              <button
                type="button"
                className={`${mini} disabled:opacity-40 disabled:hover:bg-card`}
                aria-label={`More ${item.name}`}
                disabled={buyQty >= item.computedQty}
                title={buyQty >= item.computedQty ? 'Already the full amount the recipes need' : undefined}
                onClick={() => handleQtyStep(item, 1)}
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="min-h-11 px-2 text-sm font-semibold text-primary-text hover:underline"
                onClick={() => setEditingKey(null)}
              >
                Done
              </button>
            </div>
          ) : (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="min-w-[70px] shrink-0 cursor-default text-right font-semibold text-primary-text tabular-nums">
                    {qtyText}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="left">
                  <div className="text-xs space-y-1 max-w-48">
                    {item.contributions.map((c, i) => (
                      <div key={i} className="flex items-baseline gap-1">
                        <span className="font-medium tabular-nums">
                          {c.scaledQty !== null ? qtyWithUnit(c.scaledQty, item.unit) : '?'}
                        </span>
                        <span className="text-muted-foreground">· {c.recipeName}</span>
                        {c.scaleFactor !== 1 && (
                          <span className="text-muted-foreground/70">
                            ({formatQty(c.baseQty)} ×{parseFloat(c.scaleFactor.toFixed(2))})
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </TooltipContent>
              </Tooltip>
              {!item.filtered && (
                <button
                  type="button"
                  className={mini}
                  aria-label={`Change how much ${item.name} to buy`}
                  onClick={() => setEditingKey(item.key)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )
        )}
      </div>
    )
  }

  const hasRecipes = recipeSelections.length > 0

  return (
    <div className="flex flex-wrap items-start gap-8">
      {/* Left (top on phones) — this week's recipes, with servings */}
      <section aria-label="This week's recipes" className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl font-bold">Recipes · {recipeSelections.length}</h2>
          <Link to="/recipes" className="text-sm font-semibold text-primary-text hover:underline">Add more</Link>
        </div>
        {hasRecipes && <SaveWeekButton />}
        {!hasRecipes ? (
          <div className="rounded-[18px] border border-dashed border-input bg-card px-6 py-10 text-center text-sm text-muted-foreground">
            Pick recipes with the basket button on the Recipes tab.
          </div>
        ) : (
          recipeSelections.map(renderRecipe)
        )}
      </section>

      {/* Right (below on phones) — the merged list, grouped by aisle */}
      <section aria-label="Shopping list" className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="flex-[1_1_auto] text-2xl font-bold">
            Shopping list{hasRecipes ? ` · ${openCount} to buy` : ''}
          </h2>
          {hasRecipes && (
            <>
              <button
                type="button"
                onClick={handleCopyForReminders}
                className="flex h-11 items-center gap-1.5 rounded-full border border-input px-4 text-sm font-semibold hover:bg-accent transition-colors"
              >
                <Copy className="h-4 w-4" />
                Copy for Reminders
              </button>
              <Link
                to="/ordering"
                className="flex h-11 items-center gap-1.5 rounded-full bg-secondary px-[18px] text-sm font-bold text-secondary-foreground hover:opacity-90 transition-opacity"
              >
                Preview AH order
                {matches && matches.total > 0 && (
                  <span className="font-semibold opacity-80">· {matches.matched} of {matches.total} matched</span>
                )}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          )}
        </div>
        {recipeSelections.length > 1 && (
          <div role="group" aria-label="Show ingredients for" className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={!filtering}
              onClick={() => setPickedIds([])}
              className={`${chip} ${!filtering ? chipOn : chipOff}`}
            >
              All recipes
            </button>
            {recipeSelections.map(({ recipe_id }) => {
              const on = filterIds.includes(recipe_id)
              return (
                <button
                  key={recipe_id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPickedIds(toggleRecipe(filterIds, recipe_id))}
                  className={`${chip} max-w-[14rem] truncate ${on ? chipOn : chipOff}`}
                >
                  {recipesMap[recipe_id]?.name ?? '…'}
                </button>
              )
            })}
          </div>
        )}
        {hasRecipes && (
          <p className="-mt-2 text-sm text-muted-foreground">
            {filtering
              ? `Showing what ${filterIds.length === 1 ? 'this recipe needs' : `these ${filterIds.length} recipes need`}. Ticking a line ticks it on the whole list; only what is shown is copied.`
              : 'Tick what you already have; ticked items aren\'t copied or sent.'}
          </p>
        )}

        <TooltipProvider>
          {!hasRecipes && (
            <div className="rounded-[18px] border border-dashed border-input bg-card px-6 py-10 text-center text-sm text-muted-foreground">
              Your list is empty.
            </div>
          )}
          {groupedItems.map(({ aisle, items }) => (
            <div key={aisle} className="flex flex-col rounded-[18px] border border-border bg-card px-[18px] py-1.5">
              <h3 className="pb-1.5 pt-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-secondary">{aisle}</h3>
              {items.map(renderItem)}
            </div>
          ))}
          {checkedItems.length > 0 && (
            <div className="flex flex-col rounded-[18px] border border-dashed border-input bg-card px-[18px] pb-3 pt-1.5">
              <div className="flex items-center gap-2.5 pb-1.5 pt-2.5">
                <h3 className="flex-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Already have · {checkedItems.length}
                </h3>
                {hasChecked && !filtering && (
                  <button
                    type="button"
                    onClick={clearChecked}
                    className="flex h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-primary-text hover:bg-accent transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear ticked
                  </button>
                )}
              </div>
              {checkedItems.map(renderItem)}
            </div>
          )}
        </TooltipProvider>
      </section>
    </div>
  )
}
