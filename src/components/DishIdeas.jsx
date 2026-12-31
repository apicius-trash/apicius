import { useState } from 'react'
import { Sparkles, Loader2, ExternalLink } from 'lucide-react'
import { useDishIdeas } from '@/hooks/useDishIdeas'
import { sourceSearchUrl, CUISINE_OPTIONS, TIME_OPTIONS, DIET_OPTIONS } from '@/lib/dishIdeas'
import { recipeCountText } from '@/lib/searchNotice'

// Dish ideas (docs/adr/0038): Gemini names dishes from the chips; tapping one searches the catalogue, and each
// source button opens a web search for it on that site. Asked only when the button is tapped. The cuisine, time and
// diet rows above the button are optional (Any) and only steer the AI.
function ChoiceRow({ label, options, value, onChange }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(option => (
          <button
            key={option.label}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`h-8 rounded-full border px-3 text-sm font-semibold transition-colors ${
              value === option.value ? 'border-foreground bg-foreground text-background' : 'border-input hover:bg-accent'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function DishIdeas({ chips, choices, prefs, onPrefsChange, recipeCount, onPick }) {
  const { dishes, sources, busy, error, ask } = useDishIdeas()
  const [picked, setPicked] = useState('')
  const { cuisine, maxMinutes, diet } = prefs
  const setPref = (key) => (value) => onPrefsChange({ ...prefs, [key]: value })

  function pick(dish) {
    setPicked(dish)
    onPick(dish)
  }

  return (
    <div className="flex max-w-[760px] flex-col gap-3">
      <ChoiceRow label="Cuisine" options={CUISINE_OPTIONS} value={cuisine} onChange={setPref('cuisine')} />
      <ChoiceRow label="Time to cook" options={TIME_OPTIONS} value={maxMinutes} onChange={setPref('maxMinutes')} />
      <ChoiceRow label="Diet" options={DIET_OPTIONS} value={diet} onChange={setPref('diet')} />
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setPicked(''); ask(chips, { ...choices, cuisine, maxMinutes, diet }) }}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-input px-3.5 text-sm font-semibold hover:bg-accent disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          {busy ? 'Thinking…' : dishes.length > 0 ? 'More dish ideas' : 'Get dish ideas'}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      {dishes.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Tap a dish to search your recipes for it.</p>
          <div className="flex flex-wrap gap-2">
            {dishes.map(dish => (
              <button
                key={dish}
                type="button"
                aria-pressed={picked === dish}
                onClick={() => pick(dish)}
                className={`h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
                  picked === dish ? 'border-foreground bg-foreground text-background' : 'border-input hover:bg-accent'
                }`}
              >
                {dish}
              </button>
            ))}
          </div>
        </div>
      )}
      {picked && (
        <div className="flex flex-col gap-2">
          {typeof recipeCount === 'number' && (
            <p className="text-sm font-semibold">
              {recipeCount === 0 ? `No recipes in Apicius match "${picked}" yet.` : `${recipeCountText(recipeCount)} in Apicius match "${picked}".`}
            </p>
          )}
          {sources.length > 0 && (
            <>
              <p className="text-sm text-muted-foreground">
                {recipeCount === 0 ? 'Find it online:' : <>Find &quot;{picked}&quot; on a site used in Apicius:</>}
              </p>
              <div className="flex flex-wrap gap-2">
                {sources.map(source => (
                  <a
                    key={source.label}
                    href={sourceSearchUrl(picked, source, prefs)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input px-3.5 text-sm font-semibold hover:bg-accent"
                  >
                    {source.label}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
