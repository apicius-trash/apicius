import { ingredientWeight } from '@/lib/weights'

/** The switch above the ingredient list (docs/adr/0026). */
export function WeightSwitch({ on, onChange }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`h-9 rounded-full border px-4 text-sm font-semibold transition-colors ${
        on ? 'border-foreground bg-foreground text-background' : 'border-input bg-card text-foreground hover:bg-accent'
      }`}
    >
      Show weights
    </button>
  )
}

/** The muted "~120 g" beside an ingredient; nothing when there is no estimate. */
export function WeightNote({ ingredient, prefs }) {
  const weight = ingredientWeight(ingredient, prefs)
  if (!weight) return null
  return (
    <span className="ml-2 whitespace-nowrap text-[13px] text-muted-foreground" title="Estimated weight, not from the recipe">
      {weight.text}
    </span>
  )
}

/** True when at least one ingredient has a stored estimate, so the switch has something to show. */
export function hasWeights(ingredients) {
  return (ingredients ?? []).some(i => i?.weight_g != null)
}
