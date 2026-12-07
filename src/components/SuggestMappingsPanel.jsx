import { useState } from 'react'
import { AlertTriangle, Check, Home, Loader2, Sparkles, Undo2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import IngredientMapForm from '@/components/IngredientMapForm'
import ProductThumb from '@/components/ProductThumb'
import { toMappingRow } from '@/lib/ingredientMappings'
import { lineNeed, pickSuggestion, unmappedLines } from '@/lib/mappingSuggestions'

const euro = (price) => (price == null ? null : `€${Number(price).toFixed(2)}`)

// "Suggest AH products" on this week's preview: looks up every recipe ingredient that is
// still free text (one retailer-products search each, one after the other), suggests a
// product for each (src/lib/mappingSuggestions.js) and lets the household accept, pick
// another, mark "always at home" or skip. Only accepted suggestions are saved, as normal
// ingredient mappings, so the preview re-plans with them straight away.
export default function SuggestMappingsPanel({ preview, ingredientMappings, onClose }) {
  const [lookedAt, setLookedAt] = useState([]) // names from earlier batches
  const [names, setNames] = useState(() => unmappedLines(preview))
  const [items, setItems] = useState(null) // [{ name, suggestion, error, status }]
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(null)

  const update = (name, patch) => setItems(list => list.map(i => (i.name === name ? { ...i, ...patch } : i)))

  async function lookUp(batch = names) {
    setBusy(true)
    setProgress(0)
    const found = []
    for (const name of batch) {
      const result = await ingredientMappings.searchProducts(name, { suggest: true })
      found.push(result.error
        ? { name, suggestion: null, error: result.error, status: 'open' }
        : { name, suggestion: pickSuggestion(result), searchedFor: result.searchedFor?.[0] ?? null, error: null, status: 'open' })
      setProgress(found.length)
    }
    setItems(found)
    setBusy(false)
  }

  async function save(item, choice, status) {
    const result = toMappingRow({ name: item.name, ...choice })
    if (!result.ok) { toast.error(result.message); return false }
    const message = await ingredientMappings.save(result.row)
    if (message) { toast.error(`Could not save the mapping for ${item.name}: ${message}`); return false }
    update(item.name, { status, key: result.row.ingredient_key })
    return true
  }

  // Unmap, right next to "Mapped" / "Always at home" (7 Dec 2026): the item is open again.
  async function unmap(item) {
    const message = await ingredientMappings.remove(item.key)
    if (message) { toast.error(`Could not unmap ${item.name}: ${message}`); return }
    update(item.name, { status: 'open', key: null })
    toast.success(`${item.name} is no longer mapped`)
  }

  async function acceptAllSure() {
    setBusy(true)
    let saved = 0
    for (const item of items) {
      if (item.status === 'open' && item.suggestion?.sure && await save(item, { product: item.suggestion.product }, 'accepted')) saved++
    }
    setBusy(false)
    if (saved) toast.success(`${saved} ingredient${saved === 1 ? '' : 's'} mapped`)
  }

  // The next batch: ingredients still text on the preview that no batch has looked at yet.
  const seenSoFar = [...lookedAt, ...names]
  const nextBatch = items ? unmappedLines(preview, { skip: seenSoFar }) : []
  function lookUpNext() {
    setLookedAt(seenSoFar)
    setNames(nextBatch)
    setItems(null)
    lookUp(nextBatch)
  }

  const open = items?.filter(i => i.status === 'open') ?? []
  const sureOpen = open.filter(i => i.suggestion?.sure).length
  // No suggestion at all (nothing found, or the lookup failed): needs a person's decision.
  const noMatchOpen = open.filter(i => !i.suggestion?.product).length
  const ghostPill = 'h-9 rounded-full px-3 text-sm font-semibold'

  return (
    <div className="space-y-4 rounded-[18px] border border-border bg-banner p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold"><Sparkles className="h-4 w-4 text-primary-text" aria-hidden="true" /> Suggest AH products</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {names.length} recipe ingredient{names.length === 1 ? '' : 's'} in this batch {names.length === 1 ? 'is' : 'are'} still text on your AH list. Each is looked up the way you would: a web search for its name at Albert Heijn, then an AH search. Suggestions are only saved when you accept them, and are used for every recipe from then on.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close suggestions" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-accent">
          <X className="h-4 w-4" />
        </button>
      </div>

      {!items && (
        <Button onClick={() => lookUp()} disabled={busy} className="h-11 rounded-full px-5 font-semibold">
          {busy
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Looking up {Math.min(progress + 1, names.length)} of {names.length}…</>
            : <>Look up {names.length} ingredient{names.length === 1 ? '' : 's'} on AH</>}
        </Button>
      )}

      {items && (
        <>
          {noMatchOpen > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-[14px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <span>
                <span className="font-semibold">{noMatchOpen} ingredient{noMatchOpen === 1 ? ' has' : 's have'} no match.</span>{' '}
                Pick another product, mark it At home, or Skip to leave it as text on your AH list.
              </span>
            </p>
          )}
          {sureOpen > 0 && (
            <Button onClick={acceptAllSure} disabled={busy} className="h-11 rounded-full bg-secondary px-5 font-bold text-secondary-foreground hover:bg-secondary/90">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Accept {sureOpen} good match{sureOpen === 1 ? '' : 'es'}
            </Button>
          )}
          <ul className="divide-y divide-border rounded-[14px] border border-border bg-card">
            {items.map(item => {
              const p = item.suggestion?.product
              const noMatch = item.status === 'open' && !p
              return (
                <li key={item.name} className={`px-4 py-3 ${noMatch ? 'bg-destructive/5' : ''}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    {p ? <ProductThumb src={p.imageUrl} enlargeable label={p.title} className={item.status === 'open' ? 'h-20 w-20 rounded-[10px]' : 'h-10 w-10 rounded-[10px]'} />
                      : noMatch ? <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-[10px] bg-destructive/15 text-destructive"><AlertTriangle className="h-4 w-4" aria-hidden="true" /></span>
                        : <span className="w-20 shrink-0" aria-hidden="true" />}
                    <div className="min-w-0 flex-[1_1_200px]">
                      <p className="text-[15px] font-medium">{item.name}</p>
                      {lineNeed(preview, item.name) && (
                        <p className="text-[13px] text-foreground/80">{lineNeed(preview, item.name).text}</p>
                      )}
                      <p className={`text-[13px] ${noMatch ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
                        {item.error ? `Couldn't look this up: ${item.error}`
                          : p ? <>→ {[p.title, p.salesUnitSize, euro(p.price)].filter(Boolean).join(' · ')}</>
                            : 'No AH product found — pick one, mark At home, or Skip'}
                        {item.searchedFor && item.searchedFor.toLowerCase() !== item.name.toLowerCase() && (
                          <span className="block text-xs">Searched AH for “{item.searchedFor}”</span>
                        )}
                      </p>
                      {item.status === 'open' && p && !item.suggestion.sure && (
                        <p className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-primary-text">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Not sure — check this one
                        </p>
                      )}
                    </div>
                    {(item.status === 'accepted' || item.status === 'athome') && (
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-secondary">{item.status === 'accepted' ? 'Mapped' : 'Always at home'}</span>
                        {item.key && (
                          <Button size="sm" variant="ghost" className={ghostPill} disabled={busy} onClick={() => unmap(item)} aria-label={`Unmap ${item.name}`}>
                            <Undo2 className="h-3.5 w-3.5" /> Unmap
                          </Button>
                        )}
                      </span>
                    )}
                    {item.status === 'skipped' && <span className="text-sm text-muted-foreground">Skipped</span>}
                    {item.status === 'open' && (
                      <div className="flex flex-wrap gap-1.5">
                        {p && (
                          <Button size="sm" variant="outline" className={ghostPill} disabled={busy} onClick={() => save(item, { product: p }, 'accepted')}>
                            <Check className="h-3.5 w-3.5" /> Accept
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" className={ghostPill} disabled={busy} onClick={() => setPicking(picking === item.name ? null : item.name)}>
                          Pick another
                        </Button>
                        <Button size="sm" variant="ghost" className={ghostPill} disabled={busy} onClick={() => save(item, { pantry: true }, 'athome')} aria-label={`${item.name}: always at home`}>
                          <Home className="h-3.5 w-3.5" /> At home
                        </Button>
                        <Button size="sm" variant="ghost" className={`${ghostPill} text-muted-foreground`} disabled={busy} onClick={() => update(item.name, { status: 'skipped' })}>
                          Skip
                        </Button>
                      </div>
                    )}
                  </div>
                  {item.status === 'open' && picking === item.name && (
                    <IngredientMapForm
                      name={item.name}
                      searchProducts={ingredientMappings.searchProducts}
                      onSave={async (row) => {
                        const message = await ingredientMappings.save(row)
                        if (!message) update(item.name, { status: row.pantry ? 'athome' : 'accepted', key: row.ingredient_key })
                        return message
                      }}
                      onUndo={null}
                      onDone={() => setPicking(null)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          {nextBatch.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" onClick={lookUpNext} disabled={busy || noMatchOpen > 0} className="h-11 rounded-full px-5 font-semibold">
                Look up the next {nextBatch.length} ingredient{nextBatch.length === 1 ? '' : 's'}
              </Button>
              {noMatchOpen > 0 && (
                <span className="text-sm text-muted-foreground">Deal with the ingredient{noMatchOpen === 1 ? '' : 's'} without a match first.</span>
              )}
            </div>
          ) : open.length === 0 && (
            <p className="text-sm text-muted-foreground">All done. Refresh the preview if a line doesn&apos;t show its product yet.</p>
          )}
        </>
      )}
    </div>
  )
}
