import { useEffect, useState } from 'react'
import { markIngredients, ingredientColorKey } from '@/lib/stepIngredients'

/**
 * One step with its ingredient names colored by type and underlined (docs/adr/0025).
 * Tapping a name opens a small note with the amount: amountFor(ingredient) gives its text.
 * `ingredients` are the ones as shown (scaled, in the viewer's units).
 */
export default function StepText({ text, ingredients, amountFor, enabled = true }) {
  const [openAt, setOpenAt] = useState(null)

  useEffect(() => {
    if (openAt === null) return undefined
    const close = () => setOpenAt(null)
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [openAt])

  if (!enabled) return text
  const pieces = markIngredients(text, ingredients)

  return pieces.map((piece, i) => {
    const kind = piece.ingredient ? ingredientColorKey(piece.ingredient.name) : null
    if (!kind) return piece.text
    return (
      <span key={i} className="relative">
        <button
          type="button"
          data-kind={kind}
          className="step-ingredient cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={openAt === i}
          // pointerdown on the button must not reach the document handler that closes the note
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setOpenAt(openAt === i ? null : i)}
        >
          {piece.text}
        </button>
        {openAt === i && (
          <span
            role="status"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute left-0 top-full z-20 mt-1 w-max max-w-[260px] rounded-xl border border-border bg-popover px-3 py-2 text-sm font-normal text-popover-foreground shadow-md"
          >
            {amountFor(piece.ingredient)}
          </span>
        )}
      </span>
    )
  })
}

/** The switch above the steps. */
export function StepColorSwitch({ on, onChange }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`h-9 rounded-full border px-4 text-sm font-semibold transition-colors ${
        on ? 'border-foreground bg-foreground text-background' : 'border-input bg-card text-foreground hover:bg-accent'
      }`}
    >
      Color ingredients
    </button>
  )
}
