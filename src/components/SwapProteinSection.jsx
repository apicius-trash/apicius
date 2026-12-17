import { useEffect, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { choiceIdFor, choiceKeepsOption } from '@/lib/proteinSwap'
import { useRecipeSwapOptions } from '@/hooks/useRecipeSwaps'
import SwapThinking from '@/components/SwapThinking'

const segment = (active) =>
  `h-9 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
  }`

const GROUPS = [{ id: 'everyone', label: 'Everyone' }, { id: 'half', label: 'Half & half' }]
const groupOf = (id) => (id.startsWith('half_') ? 'half' : 'everyone')

// What the half and half choice means, in words.
export function halfText(item, diet) {
  const [a, b] = item.diets
  if (item.family.startsWith('mixed_')) {
    return `Half the servings are ${a}, half ${b}. The ${diet} protein is replaced in both halves; stock and other shared bases follow the stricter diet for the whole dish.`
  }
  const other = a === diet ? b : a
  const stricter = (other === 'vegan' || (other === 'vegetarian' && diet === 'meat'))
  return `Half the servings stay ${diet}, half go ${other}.${stricter ? ` Stock and other shared bases go ${other} for the whole dish.` : ''}`
}

// Swap protein (docs/adr/0010, 0027): two steps. First who eats it — Everyone or Half & half — then which
// diets: everyone Meat, Vegetarian or Vegan (the recipe's own is the Original), or one of the three pairs.
// Then one of Gemini's options for this recipe. The options are saved per recipe and family, so they load
// straight away after the first time; "Suggest other options" asks for a new batch.
// choice = { mode, swapId }; swapRow = the chosen option's row; onChange(nextChoice, swapRow) — the parent applies and saves it.
export default function SwapProteinSection({ recipe, menu, choice, swapRow, onChange, inList }) {
  const items = [...menu.everyone, ...menu.half]
  const [selectedId, setSelectedId] = useState(() => choiceIdFor(menu.diet, swapRow?.direction, choice.mode) ?? 'original')
  const [group, setGroup] = useState(() => groupOf(selectedId))
  const item = items.find(i => i.id === selectedId) ?? menu.everyone.find(i => i.original)
  const family = item.family
  const { options, loading, error, load, more } = useRecipeSwapOptions(recipe.id, family)
  const swapping = item.mode !== 'original'

  // The household's saved pick (or an option just chosen) decides what is selected.
  useEffect(() => {
    if (choice.mode === 'original') setSelectedId('original')
    else if (swapRow) setSelectedId(choiceIdFor(menu.diet, swapRow.direction, choice.mode) ?? 'original')
  }, [choice.mode, swapRow, menu.diet])
  useEffect(() => { if (selectedId !== 'original') setGroup(groupOf(selectedId)) }, [selectedId])

  // Load the options the first time a swap is picked (or when the pick already has one).
  useEffect(() => {
    if (swapping && options === null && !loading && !error) load()
  }, [swapping, options, loading, error, load])

  // A swap with no option chosen yet takes the first one, so the page changes at once.
  useEffect(() => {
    if (swapping && !choice.swapId && options?.length && options[0].direction === family) onChange({ ...choice, swapId: options[0].id }, options[0])
  }, [swapping, choice, options, family, onChange])

  function pickItem(next) {
    setSelectedId(next.id)
    if (next.mode === 'original') return onChange({ mode: 'original', swapId: null }, null)
    const keep = choiceKeepsOption(next, swapRow)
    onChange({ mode: next.mode, swapId: keep ? choice.swapId : null }, keep ? swapRow : null)
  }

  const shown = group === 'half' ? menu.half : menu.everyone
  const fits = options?.filter(o => o.direction === family) ?? null

  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-border bg-card p-5" aria-label="Swap protein">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-[15px] font-semibold">Swap protein</h2>
        <div role="radiogroup" aria-label="Who eats it" className="flex flex-wrap gap-1 rounded-full border border-border bg-background p-1">
          {GROUPS.map(g => (
            <button key={g.id} type="button" role="radio" aria-checked={group === g.id} className={segment(group === g.id)} onClick={() => setGroup(g.id)}>
              {g.label}
            </button>
          ))}
        </div>
      </div>
      <div role="radiogroup" aria-label={group === 'half' ? 'Which two diets' : 'Which diet'} className="flex flex-wrap gap-1 self-start rounded-full border border-border bg-background p-1">
        {shown.map(c => (
          <button key={c.id} type="button" role="radio" aria-checked={selectedId === c.id} className={segment(selectedId === c.id)} onClick={() => pickItem(c)}>
            {c.label}{c.original ? ' (original)' : ''}
          </button>
        ))}
      </div>

      {swapping && (
        <>
          {item.mode === 'half' && <p className="text-[13px] text-muted-foreground">{halfText(item, menu.diet)}</p>}
          {loading && (
            <SwapThinking direction={family} mode={item.mode} diet={menu.diet}>
              Asking Gemini for ideas… this can take up to a minute the first time.
            </SwapThinking>
          )}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}{' '}
              <button type="button" className="font-semibold underline underline-offset-2" onClick={load}>Try again</button>
            </p>
          )}
          {fits?.length === 0 && !loading && <p className="text-sm text-muted-foreground">No options for this recipe yet.</p>}
          {fits?.length > 0 && (
            <ul className="flex flex-col gap-2" role="radiogroup" aria-label="Swap options">
              {fits.map(o => {
                const active = o.id === choice.swapId
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChange({ ...choice, swapId: o.id }, o)}
                      className={`flex w-full items-start gap-3 rounded-[14px] border p-3 text-left transition-colors ${
                        active ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'
                      }`}
                    >
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>
                        {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-semibold">{o.title}</span>
                        {o.summary && <span className="text-sm text-muted-foreground">{o.summary}</span>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {options !== null && (
            <button
              type="button"
              disabled={loading}
              onClick={more}
              className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-primary-text hover:underline disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Suggest other options
            </button>
          )}
          <p className="text-[13px] text-muted-foreground">
            {inList
              ? "Saved for this week's pick — the Shopping tab and AH order use it, for everyone in your household."
              : "Add the recipe to this week and this swap goes on the list with it."}
          </p>
        </>
      )}
    </section>
  )
}
