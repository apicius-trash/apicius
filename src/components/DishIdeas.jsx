import { useState } from 'react'
import { Sparkles, Loader2, ExternalLink } from 'lucide-react'
import { useDishIdeas } from '@/hooks/useDishIdeas'
import { sourceSearchUrl } from '@/lib/dishIdeas'
import { recipeCountText } from '@/lib/searchNotice'

// Dish ideas (docs/adr/0038): Gemini names dishes from the chips; tapping one searches the catalogue, and each
// source button opens a web search for it on that site. Asked only when the button is tapped.
export default function DishIdeas({ chips, choices, recipeCount, onPick }) {
  const { dishes, sources, busy, error, ask } = useDishIdeas()
  const [picked, setPicked] = useState('')

  function pick(dish) {
    setPicked(dish)
    onPick(dish)
  }

  return (
    <div className="flex max-w-[760px] flex-col gap-3">
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setPicked(''); ask(chips, choices) }}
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
              <p className="text-sm text-muted-foreground">Find &quot;{picked}&quot; on a site used in Apicius:</p>
              <div className="flex flex-wrap gap-2">
                {sources.map(source => (
                  <a
                    key={source.label}
                    href={sourceSearchUrl(picked, source)}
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
