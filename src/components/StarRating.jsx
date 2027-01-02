import { Minus, Plus, Star } from 'lucide-react'
import { RATING_MAX, RATING_MIN, ratingText, starFill, stepRating, tapStar } from '@/lib/rating'

// Picking a rating in tenths of a star: tap a star for the whole number, then − and + for the tenths. Tapping the
// star of a whole number again clears it. Used by "I cooked this" and the check-in card. value 0 = no rating.
export default function StarRating({ value, onChange, starClassName = 'h-8 w-8', disabled = false }) {
  const step = (direction, label, Icon, atEnd) => (
    <button type="button" aria-label={label} disabled={disabled || atEnd} onClick={() => onChange(stepRating(value, direction))}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-input hover:bg-accent disabled:opacity-40">
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1" role="group" aria-label="Rating (optional)">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" aria-pressed={value > 0 && Math.floor(value) === n} aria-label={ratingText(n)} disabled={disabled}
            onClick={() => onChange(tapStar(value, n))} className="p-0.5">
            <span className={`relative block ${starClassName}`}>
              <Star className={`absolute inset-0 ${starClassName} text-muted-foreground`} aria-hidden="true" />
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${starFill(value, n) * 100}%` }}>
                <Star className={`${starClassName} max-w-none fill-amber-400 text-amber-400`} aria-hidden="true" />
              </span>
            </span>
          </button>
        ))}
      </div>
      {value > 0 ? (
        <div className="flex items-center gap-1.5">
          {step(-1, 'A tenth of a star less', Minus, value <= RATING_MIN)}
          <span className="min-w-9 text-center text-base font-semibold tabular-nums" aria-live="polite">{value.toFixed(1)}</span>
          {step(1, 'A tenth of a star more', Plus, value >= RATING_MAX)}
        </div>
      ) : (
        <span className="text-xs text-muted-foreground">optional</span>
      )}
    </div>
  )
}
