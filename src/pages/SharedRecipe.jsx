import { useEffect, useMemo, useState } from 'react'
import { originalNameLabel } from '@/lib/originalName'
import { Link, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSharedRecipe, joinFromLink } from '@/hooks/useSharedRecipe'
import { checkInviteEmail } from '@/lib/social'
import DishHistory from '@/components/DishHistory'
import ScaleControls, { segment } from '@/components/ScaleControls'
import { initialScaleState } from '@/lib/listServings'
import { scaleFactorFromState } from '@/lib/scaleState'
import { scaleIngredients, scaleStepText } from '@/lib/scaling'
import { formatTemperatureText } from '@/lib/units'
import StepText, { StepColorSwitch, StepTechniqueSwitch } from '@/components/StepText'
import TechniquePanel from '@/components/TechniquePanel'
import { useTechniqueLinks } from '@/hooks/useTechniqueLinks'
import { useStepColors } from '@/hooks/useStepColors'
import { useWeights } from '@/hooks/useWeights'
import { WeightSwitch, WeightNote, hasWeights } from '@/components/IngredientWeights'
import SharedSwapPicker from '@/components/SharedSwapPicker'
import { applySwap, offeredSwapMenu, recipeDiet, sharedSwapChoice } from '@/lib/proteinSwap'
import { videoCreatorLabel } from '../../supabase/functions/_shared/videoImport.ts'
import { sharedIngredientLine, sharedTimes, joinFailureMessage, joinWording, unitPrefsFor, unitSystemFor } from '@/lib/shareLink'

const NUTRITION = [
  ['calories_kcal', 'Calories', 'kcal'], ['fat_g', 'Fat', 'g'], ['saturated_fat_g', 'Saturated fat', 'g'],
  ['carbs_g', 'Carbohydrates', 'g'], ['sugar_g', 'Sugars', 'g'], ['fibre_g', 'Fibre', 'g'],
  ['protein_g', 'Protein', 'g'], ['salt_g', 'Salt', 'g'],
]

// The public page for a share link (docs/adr/0020): one recipe, read-only, no login. Only the sharer's first name shows, in the join box.
// The address is the only thing that opens it. Search engines are told to stay away.
export default function SharedRecipe() {
  const { token } = useParams()
  const { state, recipe, sharedBy, daysLeft } = useSharedRecipe(token)

  return (
    <PublicShell label="Shared by a friend">
      {state === 'loading' && <PublicLoading what="recipe" />}
      {state === 'unavailable' && <PublicUnavailable />}
      {state === 'error' && <PublicError what="recipe" />}
      {state === 'ok' && <RecipeView recipe={recipe} daysLeft={daysLeft} token={token} sharedBy={sharedBy} />}
    </PublicShell>
  )
}

/** The frame of every public link page (recipe and menu): header, footer, and "do not index" for search engines. */
export function PublicShell({ label, children }) {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
        <header className="flex items-baseline justify-between gap-3">
          <span className="text-xl font-bold">Apicius</span>
          <span className="text-sm text-muted-foreground">{label}</span>
        </header>
        {children}
        <footer className="flex gap-4 text-xs text-muted-foreground">
          <Link to="/terms" className="underline">Terms</Link>
          <Link to="/privacy" className="underline">Privacy</Link>
        </footer>
      </div>
    </div>
  )
}

export function PublicLoading({ what }) {
  return (
    <div className="flex justify-center py-16" role="status" aria-label={`Loading ${what}`}>
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  )
}

export function PublicUnavailable() {
  return (
    <div className="rounded-[18px] border border-border bg-card p-6">
      <h1 className="text-xl font-bold">This link is no longer available</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have ended or been stopped by the person who shared it. Ask them for a new one.</p>
    </div>
  )
}

export function PublicError({ what }) {
  return (
    <div className="rounded-[18px] border border-border bg-card p-6">
      <h1 className="text-xl font-bold">Couldn&apos;t load this {what}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Wait a moment and reload the page.</p>
    </div>
  )
}

// `servings`: start scaled to this many (a menu's guest count); without it the recipe starts as written.
export function RecipeView({ recipe, daysLeft, token, servings = null, sharedBy = null }) {
  const times = sharedTimes(recipe.prep_time_minutes, recipe.cook_time_minutes)
  const facts = [times, recipe.servings ? `Serves ${recipe.servings}` : '', recipe.difficulty, recipe.cuisine].filter(Boolean)
  const nutrition = NUTRITION.filter(([key]) => recipe.nutrition?.[key] != null)
  const estimated = recipe.nutrition?.estimated ?? []

  // The same scaling as inside the app (src/lib/scaling.js), done in the browser; nothing is saved.
  // Visitors have no saved unit preferences, so they pick US or metric here.
  const originalIngredients = useMemo(() => recipe.ingredients.map((ingredient, i) => ({ ...ingredient, id: String(i), display_order: i + 1 })), [recipe])

  // Saved swap options (docs/adr/0029): the visitor switches between them like in the app; nothing is saved or asked of Gemini.
  const swaps = useMemo(() => (recipe.swaps ?? []).map((swap, i) => ({ ...swap, id: String(i) })), [recipe])
  const swapMenu = useMemo(() => offeredSwapMenu(recipe, swaps), [recipe, swaps])
  const [swapPick, setSwapPick] = useState({ itemId: 'original', swapId: null })
  const swapChoice = swapMenu ? sharedSwapChoice(swapMenu, swaps, swapPick.itemId, swapPick.swapId) : null
  const swapped = useMemo(
    () => applySwap({ ingredients: originalIngredients, steps: recipe.steps, swap: swapChoice?.swap ?? null, mode: swapChoice?.mode, diet: recipeDiet(recipe) }),
    [originalIngredients, recipe, swapChoice?.swap, swapChoice?.mode],
  )
  const ingredients = swapped.ingredients
  const steps = swapped.steps
  const [scaleState, setScaleStateRaw] = useState(() => initialScaleState(recipe, servings ? { servings } : null))
  const [stepColors, setStepColors] = useStepColors()
  const [techniqueLinks, setTechniqueLinks] = useTechniqueLinks()
  const [technique, setTechnique] = useState(null)
  const [showWeights, setShowWeights] = useWeights()
  const [system, setSystem] = useState(() => unitSystemFor(typeof navigator === 'undefined' ? undefined : navigator.language))
  const setScaleState = (patch) => setScaleStateRaw(prev => ({ ...prev, ...patch }))
  const prefs = unitPrefsFor(system)
  const scaleFactor = scaleFactorFromState(scaleState, ingredients, recipe.servings)
  const scaleFailed = scaleState.mode != null && scaleFactor == null
  const shown = scaleFactor != null ? scaleIngredients(ingredients, scaleFactor) : ingredients

  return (
    <article className="flex flex-col gap-6">
      {recipe.cover_url && (
        <img src={recipe.cover_url} alt="" className="max-h-80 w-full rounded-[18px] object-cover" referrerPolicy="no-referrer" />
      )}
      <div>
        <h1 className="text-[28px] font-bold leading-tight">{recipe.name}</h1>
        {originalNameLabel(recipe) && <p className="mt-1 text-lg text-muted-foreground">{originalNameLabel(recipe)}</p>}
        <DishHistory recipe={recipe} />
        {recipe.source_name && <p className="mt-1 text-sm text-muted-foreground">From {recipe.source_name}</p>}
        {videoCreatorLabel(recipe.video_creator) && <p className="mt-1 text-sm text-muted-foreground">{videoCreatorLabel(recipe.video_creator)}</p>}
        {facts.length > 0 && <p className="mt-2 text-sm">{facts.join(' · ')}</p>}
      </div>

      {ingredients.length > 0 && (
        <ScaleControls
          recipe={recipe}
          ingredients={ingredients}
          scaleState={scaleState}
          setScaleState={setScaleState}
          scaleFailed={scaleFailed}
        />
      )}

      {swapMenu && <SharedSwapPicker menu={swapMenu} swaps={swaps} value={swapPick} onChange={setSwapPick} />}

      {ingredients.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Ingredients</h2>
            {hasWeights(ingredients) && <WeightSwitch on={showWeights} onChange={setShowWeights} />}
            <div role="group" aria-label="Units" className="flex gap-1 rounded-full border border-border bg-card p-1">
              <button type="button" aria-pressed={system === 'us'} className={segment(system === 'us')} onClick={() => setSystem('us')}>US · °F</button>
              <button type="button" aria-pressed={system === 'metric'} className={segment(system === 'metric')} onClick={() => setSystem('metric')}>Metric · °C</button>
            </div>
          </div>
          <ul className="list-disc space-y-1 pl-5">
            {shown.map(ingredient => (
              <li key={ingredient.id}>
                {sharedIngredientLine(ingredient, prefs)}
                {showWeights && <WeightNote ingredient={ingredient} prefs={prefs} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {steps.length > 0 && (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Steps</h2>
            <div className="flex flex-wrap gap-2">
              {ingredients.length > 0 && <StepColorSwitch on={stepColors} onChange={setStepColors} />}
              <StepTechniqueSwitch on={techniqueLinks} onChange={setTechniqueLinks} />
            </div>
          </div>
          <ol className="list-decimal space-y-3 pl-5">
            {steps.map((step, i) => (
              <li key={i}>
                <StepText
                  text={formatTemperatureText(scaleStepText(step, scaleFactor, prefs), prefs.temperature_unit)}
                  ingredients={shown}
                  enabled={stepColors}
                  onTechnique={techniqueLinks ? setTechnique : null}
                  amountFor={(ingredient) => sharedIngredientLine(ingredient, prefs)}
                />
              </li>
            ))}
          </ol>
          <TechniquePanel id={technique} onChange={setTechnique} />
        </section>
      )}

      {nutrition.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Nutrition per serving</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            {nutrition.map(([key, label, unit]) => (
              <div key={key}>
                <dt className="text-muted-foreground">{label}{estimated.includes(key) ? ' (estimate)' : ''}</dt>
                <dd className="font-semibold">{recipe.nutrition[key]} {unit}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <JoinForm token={token} sharedBy={sharedBy} />
      <p className="text-xs text-muted-foreground">
        This link works for {daysLeft} more {daysLeft === 1 ? 'day' : 'days'}.
      </p>
    </article>
  )
}

// Enter an email to get an invite from the person who shared (the same invite they could send by hand).
// The link's token can be a recipe's or a menu's (the invite-from-link function takes both); `sharedBy` is the sharer's
// first name, for the wording (src/lib/shareLink.js joinWording).
export function JoinForm({ token, sharedBy = null }) {
  const words = joinWording(sharedBy)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function submit(e) {
    e.preventDefault()
    const check = checkInviteEmail(email)
    if (!check.ok) { setError(check.message); return }
    setError('')
    setBusy(true)
    const result = await joinFromLink(token, check.email)
    setBusy(false)
    if (result.ok) setDone(result.message)
    else setError(joinFailureMessage(result.status))
  }

  return (
    <section className="rounded-[18px] border border-border bg-banner p-5">
      <h2 className="text-lg font-bold">{words.headline}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{words.line}</p>
      {done ? (
        <p className="mt-3 text-sm font-medium" role="status">{done}</p>
      ) : (
        <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row" noValidate>
          <Input
            type="email"
            inputMode="email"
            autoComplete="email"
            aria-label="Your email address"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 flex-1"
          />
          <Button type="submit" disabled={busy} className="h-11 rounded-full px-5 font-semibold">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {words.button}
          </Button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
      <p className="mt-3 text-xs text-muted-foreground">
        We use your email only to send the invitation. See the <Link to="/privacy" className="underline">privacy policy</Link>.
      </p>
    </section>
  )
}
