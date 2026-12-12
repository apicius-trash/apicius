import { Minus, Plus, RotateCcw } from 'lucide-react'
import { unitOptionsFor, unitOptionValueFor } from '@/lib/units'

export const segment = (active) =>
  `h-9 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
  }`

const fieldClass = 'h-11 rounded-xl border border-input bg-card px-3 text-base text-foreground'

// Scale-by-servings and scale-by-ingredient controls for the ingredients
// list below. Purely a view-time transform (see src/lib/scaling.js) —
// never writes anything back to the recipe or the shopping list.
export default function ScaleControls({ recipe, ingredients, scaleState, setScaleState, scaleFailed }) {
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
