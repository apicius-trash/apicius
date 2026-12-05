import { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, RefreshCw, Sparkles, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { dishDetail, dishLabel, isAiDish, isChosen, ownDishError, tasteAtlasLink } from '@/lib/foodDishes'
import { clearFoodPhotoDish, keepFoodPhotoDish, savedDishSuggestions, setFoodPhotoDish, suggestDish } from '@/hooks/useFoodPhotos'

// The dish in one of my food photos (docs/adr/0012, F3b). Gemini's up to 3 suggestions (made
// automatically when the photo was added) are shown only to me. Since 1 Dec 2026 the most likely
// one is the photo's dish straight away, seen by everyone as an "AI estimate" until I Keep it,
// Replace it (another suggestion or my own) or remove it. Every change saves straight away.
/** "AI estimate", for a dish tagged automatically and not yet kept or replaced by the owner. */
export function AiBadge({ className = '' }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary-text ${className}`}>
      <Sparkles className="h-3 w-3" aria-hidden="true" /> AI estimate
    </span>
  )
}

export default function DishSection({ photo, onChanged }) {
  const [suggestions, setSuggestions] = useState(null) // null: loading
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [changing, setChanging] = useState(false)
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const chosen = dishLabel(photo)

  useEffect(() => {
    setSuggestions(null); setChanging(false); setTyping(false); setText('')
    let live = true
    savedDishSuggestions(photo.id).then(s => { if (live) setSuggestions(s) })
    return () => { live = false }
  }, [photo.id])

  async function ask(again) {
    setAsking(true)
    const { suggestions: s, message } = await suggestDish(photo.id, again)
    setAsking(false)
    if (message) { toast.error(message); return }
    setSuggestions(s)
    if (!s.length) toast.info("Couldn't spot a dish in this photo. Type your own.")
  }

  async function save(run) {
    setSaving(true)
    const { message } = await run()
    setSaving(false)
    if (message) { toast.error(message); return }
    setChanging(false); setTyping(false); setText('')
    await onChanged()
  }

  const typedError = text ? ownDishError(text) : null
  const showChoices = !chosen || changing

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Dish</h3>
      {chosen ? (
        <div className="space-y-1">
          <p className="flex items-start gap-2 text-sm">
            <UtensilsCrossed className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{chosen}{dishDetail(photo) && <span className="text-muted-foreground"> · {dishDetail(photo)}</span>}</span>
            {isAiDish(photo) && <AiBadge />}
          </p>
          <a href={tasteAtlasLink(chosen)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] underline">
            Look up on TasteAtlas <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No dish yet. The AI tags one when it can; you can also pick or type one.</p>
      )}

      {showChoices && (
        <div className="space-y-2">
          {suggestions === null ? (
            <p className="flex items-center gap-2 text-[12px] text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading suggestions…</p>
          ) : suggestions.length > 0 ? (
            <ul className="space-y-1.5" aria-label="Suggested dishes">
              {suggestions.map(s => (
                <li key={s.name}>
                  <button
                    type="button"
                    disabled={saving || isChosen(photo, s)}
                    onClick={() => save(() => setFoodPhotoDish(photo.id, s, 'suggestion'))}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-input bg-card px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-60"
                  >
                    <span>
                      <span className="font-medium">{s.name}</span>
                      {dishDetail(s) && <span className="block text-[12px] text-muted-foreground">{dishDetail(s)}</span>}
                    </span>
                    {typeof s.confidence === 'number' && <span className="shrink-0 text-[11px] text-muted-foreground">{Math.round(s.confidence * 100)}%</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {typing ? (
            <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); if (!ownDishError(text)) save(() => setFoodPhotoDish(photo.id, { name: text }, 'own')) }}>
              <label htmlFor="own-dish" className="sr-only">Dish name</label>
              <div className="flex gap-2">
                <Input id="own-dish" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} placeholder="e.g. Oma's stamppot" autoFocus />
                <Button type="submit" size="sm" disabled={saving || Boolean(ownDishError(text))} className="h-10 rounded-full px-4">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
                </Button>
              </div>
              {typedError && <p className="text-[12px] text-destructive">{typedError}</p>}
            </form>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={asking || saving} onClick={() => ask(suggestions?.length > 0 || Boolean(chosen))}>
              {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {suggestions?.length ? 'Suggest again' : 'Suggest dishes'}
            </Button>
            {!typing && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setTyping(true)}>Type my own</Button>}
            {changing && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => { setChanging(false); setTyping(false) }}>Cancel</Button>}
          </div>
          <p className="text-[12px] text-muted-foreground">Suggestions come from Google&apos;s Gemini and are seen only by you.</p>
        </div>
      )}

      {chosen && !changing && (
        <div className="flex flex-wrap gap-2">
          {isAiDish(photo) && (
            <Button type="button" size="sm" disabled={saving} onClick={() => save(() => keepFoodPhotoDish(photo))}>
              <Check className="h-3.5 w-3.5" /> Keep
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setChanging(true)}>{isAiDish(photo) ? 'Replace' : 'Change dish'}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => save(() => clearFoodPhotoDish(photo.id))}>Remove dish</Button>
        </div>
      )}
    </section>
  )
}
