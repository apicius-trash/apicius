import { useState } from 'react'
import { Check } from 'lucide-react'
import { sharedSwapChoice } from '@/lib/proteinSwap'
import { halfText } from '@/components/SwapProteinSection'

const segment = (active) =>
  `h-9 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
  }`

const GROUPS = [{ id: 'everyone', label: 'Everyone' }, { id: 'half', label: 'Half & half' }]

// Swap protein on a link page (docs/adr/0029): the same two steps as the recipe page, but only over the options
// that are already saved, and nothing is saved or sent. value = { itemId, swapId }; onChange(value).
export default function SharedSwapPicker({ menu, swaps, value, onChange }) {
  const choice = sharedSwapChoice(menu, swaps, value.itemId, value.swapId)
  const [group, setGroup] = useState(() => (value.itemId.startsWith('half_') ? 'half' : 'everyone'))
  const shown = group === 'half' ? menu.half : menu.everyone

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
        {shown.length === 0 && <span className="px-3 text-sm text-muted-foreground">No options saved for this yet.</span>}
        {shown.map(c => (
          <button key={c.id} type="button" role="radio" aria-checked={choice.item.id === c.id} className={segment(choice.item.id === c.id)} onClick={() => onChange({ itemId: c.id, swapId: null })}>
            {c.label}{c.original ? ' (original)' : ''}
          </button>
        ))}
      </div>
      {choice.item.mode === 'half' && <p className="text-[13px] text-muted-foreground">{halfText(choice.item, menu.diet)}</p>}
      {choice.options.length > 0 && (
        <ul className="flex flex-col gap-2" role="radiogroup" aria-label="Swap options">
          {choice.options.map(o => {
            const active = o.id === choice.swap?.id
            return (
              <li key={o.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ itemId: choice.item.id, swapId: o.id })}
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
      <p className="text-[13px] text-muted-foreground">Swaps are suggestions written by Gemini. Check that they suit you before cooking.</p>
    </section>
  )
}
