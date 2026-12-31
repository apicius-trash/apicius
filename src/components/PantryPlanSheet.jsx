import { useState } from 'react'
import { X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { groupByCategory, proteinNames, defaultUseUp } from '@/lib/pantryPlan'

// After a pantry photo (docs/adr/0037): check what was found, pick the protein, mark what to use up, add what the
// photos missed. Nothing is saved; the answers fill the ingredient chips and the "What I have" ranking.
// The parent gives it a new key each time it opens, so it starts fresh.
const pill = (on) =>
  `h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
    on ? 'border-foreground bg-foreground text-background' : 'border-input text-foreground hover:bg-accent'
  }`

export default function PantryPlanSheet({ open, onOpenChange, details, choices, onApply }) {
  const [items, setItems] = useState(details)
  const [proteins, setProteins] = useState(choices?.proteins ?? [])
  const [useUp, setUseUp] = useState(choices ? choices.useUp : defaultUseUp(details))
  const [extras, setExtras] = useState([])
  const [draft, setDraft] = useState('')
  const [step, setStep] = useState(0)

  const proteinOptions = proteinNames(items)
  const steps = ['check', ...(proteinOptions.length ? ['protein'] : []), 'useup', 'extras']
  const current = steps[step]
  const last = step === steps.length - 1
  const toggle = (list, setList, name) => setList(list.includes(name) ? list.filter(n => n !== name) : [...list, name])

  function remove(name) {
    setItems(prev => prev.filter(i => i.name !== name))
    setProteins(prev => prev.filter(n => n !== name))
    setUseUp(prev => prev.filter(n => n !== name))
  }
  function addExtra() {
    const name = draft.trim().toLowerCase()
    setDraft('')
    if (!name || name.length > 40) return
    if (extras.includes(name) || items.some(i => i.name.toLowerCase() === name)) return
    setExtras(prev => [...prev, name])
  }
  function finish() {
    const name = draft.trim().toLowerCase()
    const all = name && !extras.includes(name) && !items.some(i => i.name.toLowerCase() === name) && name.length <= 40 ? [...extras, name] : extras
    onApply({ items, extras: all, proteins, useUp })
  }

  const useUpOptions = [...items.map(i => i.name), ...extras]
  const titles = {
    check: ['Here is what I found', 'Remove anything that is wrong.'],
    protein: ['What protein do you want to cook?', 'Only recipes that use it are shown. Pick none for any recipe.'],
    useup: ['What should be used up soon?', 'Recipes that use these come first. Fresh food is already marked.'],
    extras: ['Anything else at home?', 'Add food that is not in the photos.'],
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[88vh] max-w-xl overflow-y-auto rounded-t-3xl px-5 pb-6">
        <SheetHeader>
          <SheetTitle>{titles[current][0]}</SheetTitle>
          <SheetDescription>Step {step + 1} of {steps.length}. {titles[current][1]}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex flex-col gap-4">
          {current === 'check' && groupByCategory(items).map(group => (
            <div key={group.category} className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-muted-foreground">{group.label}</p>
              <div className="flex flex-wrap gap-2">
                {group.items.map(i => (
                  <span key={i.name} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input pl-3.5 pr-2 text-sm font-semibold">
                    {i.name}
                    <button type="button" aria-label={`Remove ${i.name}`} onClick={() => remove(i.name)} className="rounded-full p-1 hover:bg-accent">
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ))}

          {current === 'protein' && (
            <div className="flex flex-wrap gap-2">
              {proteinOptions.map(name => (
                <button key={name} type="button" aria-pressed={proteins.includes(name)} className={pill(proteins.includes(name))} onClick={() => toggle(proteins, setProteins, name)}>{name}</button>
              ))}
            </div>
          )}

          {current === 'useup' && (
            <div className="flex flex-wrap gap-2">
              {useUpOptions.map(name => (
                <button key={name} type="button" aria-pressed={useUp.includes(name)} className={pill(useUp.includes(name))} onClick={() => toggle(useUp, setUseUp, name)}>{name}</button>
              ))}
            </div>
          )}

          {current === 'extras' && (
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                <input
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addExtra() } }}
                  placeholder="For example: eggs, lemon"
                  className="h-11 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button type="button" onClick={addExtra} className="h-11 rounded-full border border-input px-4 text-sm font-semibold hover:bg-accent">Add</button>
              </div>
              {extras.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {extras.map(name => (
                    <span key={name} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input pl-3.5 pr-2 text-sm font-semibold">
                      {name}
                      <button type="button" aria-label={`Remove ${name}`} onClick={() => { setExtras(prev => prev.filter(n => n !== name)); setUseUp(prev => prev.filter(n => n !== name)) }} className="rounded-full p-1 hover:bg-accent">
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="h-11 rounded-full border border-input px-5 text-sm font-semibold hover:bg-accent disabled:opacity-40">Back</button>
          <button
            type="button"
            onClick={() => (last ? finish() : setStep(step + 1))}
            className="h-11 rounded-full bg-secondary px-6 text-sm font-bold text-secondary-foreground hover:opacity-90"
          >
            {last ? 'Show recipes' : 'Next'}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
