import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { X } from 'lucide-react'
import RecipeCatalogue from '@/components/RecipeCatalogue'
import RecipePreviewPanel from '@/components/RecipePreviewPanel'
import { useIngredientSuggestions, useIngredientFilter } from '@/hooks/useIngredientSearch'
import IngredientSearchBar from '@/components/IngredientSearch'
import WeekRecipes from '@/components/WeekRecipes'
import { useWeekRecipes } from '@/hooks/useWeekRecipes'
import { useSwapsById } from '@/hooks/useRecipeSwaps'
import { savedPickFor, weekRecipeLabel } from '@/lib/weekRecipes'
import { useIngredientMappings } from '@/hooks/useIngredientMappings'
import { toast } from 'sonner'
import { readPantryPhotos } from '@/hooks/usePantryPhoto'
import { MAX_PICK, mergeChips, pantrySummary } from '@/lib/pantryPhoto'
import { mergeDetails, pruneChoices, planSummary } from '@/lib/pantryPlan'
import PantryPlanSheet from '@/components/PantryPlanSheet'
import DishIdeas from '@/components/DishIdeas'
import Greeting from '@/components/Greeting'
import { useCatalogueFilters } from '@/hooks/useCatalogueFilters'
import { hasActiveSearch } from '@/lib/clearSearch'

const segment = (active) =>
  `h-10 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
  }`

// Recipes tab. The shopping list and the upload refresh counter live in
// AppShell (shared with the Shopping tab and the header) and arrive here
// through the router's outlet context.
export default function Recipes() {
  const [selectedRecipe, setSelectedRecipe] = useState(null)
  const { shoppingList, refreshKey } = useOutletContext()
  const [ingredientQuery, setIngredientQuery] = useState('')
  const [selectedIngredients, setSelectedIngredients] = useState([])
  const { suggestions: ingredientSuggestions, loading: suggestionsLoading } = useIngredientSuggestions(ingredientQuery)
  // 'all': the recipe must contain every chip. 'have': the chips are what I have; recipes ranked by fewest missing.
  const [ingredientMode, setIngredientMode] = useState('all')
  const { mappings } = useIngredientMappings()
  const pantryKeys = useMemo(() => mappings.filter(m => m.pantry).map(m => m.ingredient_key).sort(), [mappings])
  // Pantry planner (docs/adr/0037): what the photos showed, and the protein / use-up choices from the sheet.
  const [pantryDetails, setPantryDetails] = useState([])
  const [plan, setPlan] = useState(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetKey, setSheetKey] = useState(0)
  const choices = useMemo(() => (plan ? pruneChoices(plan, selectedIngredients) : { proteins: [], useUp: [] }), [plan, selectedIngredients])
  const { matches: ingredientMatches, ranks: ingredientRanks } = useIngredientFilter(selectedIngredients, {
    mode: ingredientMode, pantryKeys, proteins: choices.proteins, useUp: choices.useUp,
  })

  // Pantry photo (docs/adr/0037): the food Gemini sees becomes chips, and the filter shows what I can cook with them.
  const [pantryBusy, setPantryBusy] = useState(false)
  const [recipeCount, setRecipeCount] = useState(null)
  const chipsRef = useRef(selectedIngredients)
  chipsRef.current = selectedIngredients
  async function handlePantryPhotos(files) {
    const picked = [...(files ?? [])]
    if (picked.length === 0) return
    setPantryBusy(true)
    const result = await readPantryPhotos(picked)
    setPantryBusy(false)
    if (result.message) { toast.error(result.message); return }
    const { chips, added } = mergeChips(chipsRef.current, result.items)
    setSelectedIngredients(chips)
    if (added.length > 0) setIngredientMode('have')
    if (result.details.length > 0) {
      // The planning sheet: check the food, pick a protein, mark what to use up, add the rest.
      setPantryDetails(prev => mergeDetails(prev, result.details))
      setSheetKey(k => k + 1)
      setSheetOpen(true)
      return
    }
    toast(`${pantrySummary({ found: result.items.length, added: added.length })}${picked.length > MAX_PICK ? ` Only the first ${MAX_PICK} photos were used.` : ''}`)
  }

  // Chips that came from photos (or the sheet) and are still chips: what the sheet shows.
  const sheetItems = useMemo(() => {
    const have = new Set(selectedIngredients.map(c => c.toLowerCase()))
    return pantryDetails.filter(d => have.has(d.name.toLowerCase()))
  }, [pantryDetails, selectedIngredients])

  function applyPlan({ items, extras, proteins, useUp }) {
    const kept = new Set(items.map(i => i.name.toLowerCase()))
    const dropped = new Set(sheetItems.filter(i => !kept.has(i.name.toLowerCase())).map(i => i.name.toLowerCase()))
    const base = chipsRef.current.filter(c => !dropped.has(c.toLowerCase()))
    const { chips } = mergeChips(base, extras)
    setSelectedIngredients(chips)
    setPantryDetails(prev => mergeDetails(
      prev.filter(d => !dropped.has(d.name.toLowerCase())),
      extras.map(name => ({ name, category: 'other', perishable: false })),
    ))
    setPlan(pruneChoices({ proteins, useUp }, chips))
    setIngredientMode('have')
    setSheetOpen(false)
  }

  function handleSelectIngredient(term) {
    setSelectedIngredients(prev => prev.includes(term) ? prev : [...prev, term])
  }

  function handleRemoveIngredient(term) {
    setSelectedIngredients(prev => prev.filter(t => t !== term))
  }

  // A recipe opened from This week's recipes: the saved row (servings and swap to show).
  const [weekRow, setWeekRow] = useState(null)
  const weekSwaps = useSwapsById(weekRow?.swap_id ? [weekRow.swap_id] : [])
  const handleClose = useCallback(() => { setSelectedRecipe(null); setWeekRow(null) }, [])
  const openFromCatalogue = useCallback((recipe) => { setWeekRow(null); setSelectedRecipe(recipe) }, [])
  const openFromWeek = useCallback((row) => { setWeekRow(row); setSelectedRecipe(row.recipe) }, [])

  // Another tab can open a recipe here: navigate('/recipes', { state: { openRecipeId } }),
  // or this week's recipes: navigate('/recipes', { state: { tab: 'week' } }).
  const location = useLocation()
  const navigate = useNavigate()
  const [tab, setTab] = useState(location.state?.tab === 'week' ? 'week' : 'all')
  // Cuisine, time and diet chosen on "Get dish ideas" (ADR 0038): they steer the AI and the web links; time and diet also filter the list.
  const [dishPrefs, setDishPrefs] = useState({ cuisine: null, maxMinutes: null, diet: null })
  const dishIdeasShown = tab !== 'week' && ingredientMode === 'have' && selectedIngredients.length > 0
  const dishChoices = dishIdeasShown && (dishPrefs.maxMinutes != null || dishPrefs.diet) ? { maxMinutes: dishPrefs.maxMinutes, diet: dishPrefs.diet } : null
  const catalogueFilters = useCatalogueFilters()
  const canClear = hasActiveSearch({
    query: ingredientQuery, ingredients: selectedIngredients, owner: catalogueFilters.ownerFilter,
    equipment: catalogueFilters.equipmentFilter, courses: catalogueFilters.courseFilter,
  })
  // Clear search: back to every recipe. The gallery/list view and the recipes picked for shopping stay.
  function clearSearch() {
    setIngredientQuery('')
    setSelectedIngredients([])
    setIngredientMode('all')
    setPantryDetails([])
    setPlan(null)
    setDishPrefs({ cuisine: null, maxMinutes: null, diet: null })
    catalogueFilters.reset()
  }
  const week = useWeekRecipes(refreshKey)
  const askedTab = location.state?.tab
  useEffect(() => {
    if (askedTab !== 'week') return
    setTab('week'); setSelectedRecipe(null); setWeekRow(null)
    week.reload()
    navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedTab])
  // The logo or the Recipes tab, pressed while a recipe is open (AppShell): back to the grid.
  const askedHome = location.state?.home
  useEffect(() => {
    if (!askedHome) return
    setSelectedRecipe(null); setWeekRow(null)
    navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  const openRecipeId = location.state?.openRecipeId
  useEffect(() => {
    if (!openRecipeId) return
    // The state is cleared straight away (so a reload doesn't reopen it); the fetch still lands.
    supabase.from('recipes').select('*').eq('id', openRecipeId).maybeSingle().then(({ data }) => {
      if (data) setSelectedRecipe(data)
    })
    navigate(location.pathname, { replace: true, state: null })
  }, [openRecipeId, navigate, location.pathname])

  function handleDelete(recipe) {
    if (selectedRecipe?.id === recipe.id) setSelectedRecipe(null)
  }

  // The catalogue stays mounted (only hidden) while a recipe is open, so going
  // back keeps its scroll position, filters and loaded covers.
  return (
    <div className="relative h-full">
      <div
        className={`absolute inset-0 overflow-y-auto ${selectedRecipe ? 'invisible' : ''}`}
        aria-hidden={selectedRecipe ? true : undefined}
      >
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10 lg:gap-12 px-4 py-8 lg:px-6 lg:py-12">
          <section className="flex flex-col gap-5">
            <Greeting />
            <div role="tablist" aria-label="Recipes" className="flex flex-wrap gap-1 self-start rounded-[25px] border border-border bg-card p-1">
              <button type="button" role="tab" aria-selected={tab === 'all'} className={segment(tab === 'all')} onClick={() => setTab('all')}>All recipes</button>
              <button type="button" role="tab" aria-selected={tab === 'week'} className={segment(tab === 'week')} onClick={() => { setTab('week'); week.reload() }}>
                This week&apos;s recipes{week.rows.length ? ` · ${week.rows.length}` : ''}
              </button>
              <Link to="/menus" className={segment(false)} style={{ display: 'inline-flex', alignItems: 'center' }}>Menus</Link>
              <Link to="/techniques" className={segment(false)} style={{ display: 'inline-flex', alignItems: 'center' }}>Techniques</Link>
            </div>
            <div className={`max-w-[760px] ${tab === 'week' ? 'hidden' : ''}`}>
              <IngredientSearchBar
                query={ingredientQuery}
                onQueryChange={setIngredientQuery}
                suggestions={ingredientSuggestions}
                loading={suggestionsLoading}
                selected={selectedIngredients}
                onSelect={handleSelectIngredient}
                onRemove={handleRemoveIngredient}
                mode={ingredientMode}
                onModeChange={setIngredientMode}
                onPantryPhotos={handlePantryPhotos}
                pantryBusy={pantryBusy}
                recipeCount={recipeCount}
              />
              {canClear && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="mt-2.5 inline-flex h-9 items-center gap-2 rounded-full border border-input px-3.5 text-sm font-semibold hover:bg-accent"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Clear search
                </button>
              )}
            </div>
            {tab !== 'week' && ingredientMode === 'have' && (planSummary(choices) || sheetItems.length > 0) && (
              <div className="flex max-w-[760px] flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {planSummary(choices) && <p className="font-semibold">{planSummary(choices)}</p>}
                {sheetItems.length > 0 && (
                  <button type="button" className="font-semibold text-primary-text underline" onClick={() => { setSheetKey(k => k + 1); setSheetOpen(true) }}>
                    {planSummary(choices) ? 'Change' : 'Plan from my photos'}
                  </button>
                )}
              </div>
            )}
            {dishIdeasShown && (
              <DishIdeas
                chips={selectedIngredients}
                choices={choices}
                prefs={dishPrefs}
                onPrefsChange={setDishPrefs}
                recipeCount={recipeCount}
                onPick={dish => {
                  setIngredientQuery(dish)
                  setTimeout(() => document.getElementById('recipe-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
                }}
              />
            )}
          </section>

          {sheetOpen && (
            <PantryPlanSheet
              key={sheetKey}
              open={sheetOpen}
              onOpenChange={setSheetOpen}
              details={sheetItems}
              choices={plan ? choices : null}
              onApply={applyPlan}
            />
          )}

          {tab === 'week' && <WeekRecipes week={week} onOpen={openFromWeek} />}

          {/* Stays mounted on the week tab (hidden), so its filters and scroll survive. */}
          <div className={tab === 'week' ? 'hidden' : 'contents'}>
          <RecipeCatalogue
            filters={catalogueFilters}
            refreshKey={refreshKey}
            onSelect={openFromCatalogue}
            onDelete={handleDelete}
            selectedIds={shoppingList.selectedIds}
            swappedIds={shoppingList.recipeSelections.filter(r => r.swap_id).map(r => r.recipe_id)}
            onToggle={shoppingList.toggleRecipe}
            ingredientMatches={ingredientMatches}
            ingredientRanks={ingredientRanks}
            ingredientTerms={selectedIngredients}
            searchText={ingredientQuery}
            dishChoices={dishChoices}
            onCount={setRecipeCount}
          />
          </div>

          <section className="flex flex-wrap gap-6 rounded-[28px] border border-border bg-banner p-6 sm:p-10">
            <div className="flex flex-[999_1_420px] flex-col gap-3.5">
              <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-secondary">Plan once, shop once</p>
              <h2 className="text-[28px] sm:text-[34px] font-bold leading-[1.1]">Pick this week&apos;s recipes. We build the Albert Heijn list.</h2>
              <p className="max-w-[560px] text-base leading-relaxed text-muted-foreground">
                Ingredients are combined across recipes, scaled to your servings and grouped by aisle. Your staples and mapped
                ingredients go to your AH list as real products — you check the preview before anything is sent.
              </p>
            </div>
            <div className="flex flex-[1_1_260px] flex-col justify-end gap-2.5">
              <Link to="/shopping" className="flex h-[52px] items-center justify-center rounded-[14px] bg-secondary text-base font-bold text-secondary-foreground hover:opacity-90 transition-opacity">
                Review this week&apos;s list
              </Link>
              <Link to="/ordering" className="flex h-[52px] items-center justify-center rounded-[14px] border border-input text-base font-semibold hover:bg-accent transition-colors">
                Preview the AH order
              </Link>
            </div>
          </section>
        </div>
      </div>
      {selectedRecipe && (
        <div className="absolute inset-0 overflow-y-auto">
          <RecipePreviewPanel
            key={`${selectedRecipe.id}-${selectedRecipe.edited_at ?? ''}`}
            recipe={selectedRecipe}
            onClose={handleClose}
            inList={shoppingList.selectedIds.includes(selectedRecipe.id)}
            onToggle={shoppingList.toggleRecipe}
            pick={weekRow ? savedPickFor(weekRow) : (shoppingList.recipeSelections.find(r => r.recipe_id === selectedRecipe.id) ?? null)}
            // From this week's recipes the saved servings and swap are shown; changing them
            // here doesn't change this week's list.
            onSetSwap={weekRow ? undefined : shoppingList.setSwap}
            onAddWithSwap={shoppingList.addRecipeWithSwap}
            onSetServings={weekRow ? undefined : shoppingList.setServings}
            note={weekRow ? `This week's recipe: ${weekRecipeLabel(weekRow, selectedRecipe, weekSwaps[weekRow.swap_id] ?? null)}` : null}
            onEdited={(id) => supabase.from('recipes').select('*').eq('id', id).maybeSingle().then(({ data }) => { if (data) setSelectedRecipe(data) })}
          />
        </div>
      )}
    </div>
  )
}
