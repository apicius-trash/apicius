import { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, Plus, RefreshCw, Sparkles, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { canAddDish, dishDetail, nextDishPosition, ownDishError, photoDishes, plateSuggestions, tasteAtlasLink } from '@/lib/foodDishes'
import { keepFoodPhotoPlate, removeFoodPhotoPlate, savedDishSuggestions, setFoodPhotoPlate, suggestDish } from '@/hooks/useFoodPhotos'

// The dish in one of my food photos (docs/adr/0012, F3b). Gemini's up to 3 suggestions (made
// automatically when the photo was added) are shown only to me. Since 1 Dec 2026 the most likely
// one is the photo's dish straight away, seen by everyone as an "AI estimate" until I Keep it,
// Replace it (another suggestion or my own) or remove it. Every change saves straight away.
// Since 18 Dec 2026 (docs/adr/0034) a photo can have up to 6 dishes, one per plate, each with its own
// alternatives; I can change, remove or add a plate.
/** "AI estimate", for a dish tagged automatically and not yet kept or replaced by the owner. */
export function AiBadge({ className = '' }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary-text ${className}`}>
      <Sparkles className="h-3 w-3" aria-hidden="true" /> AI estimate
    </span>
  )
}

export default function DishSection({ photo, onChanged }) {
  const [saved, setSaved] = useState(null) // null: loading; else { suggestions, extra_suggestions }
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [target, setTarget] = useState(null) // the plate position being changed or added
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const dishes = photoDishes(photo)
  const nextPosition = nextDishPosition(photo)
  // With no dish yet the choices for plate 1 are open straight away.
  const open = target ?? (dishes.length === 0 ? 1 : null)

  useEffect(() => {
    setSaved(null); setTarget(null); setTyping(false); setText('')
    let live = true
    savedDishSuggestions(photo.id).then(s => { if (live) setSaved(s) })
    return () => { live = false }
  }, [photo.id])

  async function ask(again) {
    setAsking(true)
    const result = await suggestDish(photo.id, again)
    setAsking(false)
    if (result.message) { toast.error(result.message); return }
    setSaved({ suggestions: result.suggestions, extra_suggestions: result.extra_suggestions })
    if (!result.suggestions.length && !result.extra_suggestions.some(l => l?.length)) toast.info("Couldn't spot a dish in this photo. Type your own.")
    await onChanged()
  }

  async function save(run) {
    setSaving(true)
    const { message } = await run()
    setSaving(false)
    if (message) { toast.error(message); return }
    setTarget(null); setTyping(false); setText('')
    await onChanged()
  }

  function startChoosing(position) { setTarget(position); setTyping(false); setText('') }
  function cancel() { setTarget(null); setTyping(false); setText('') }

  const typedError = text ? ownDishError(text) : null
  const alternatives = open ? plateSuggestions(saved, open) : []
  const anySaved = Boolean(saved?.suggestions?.length || saved?.extra_suggestions?.some(l => l?.length))

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{dishes.length > 1 ? 'Dishes' : 'Dish'}</h3>
      {dishes.length === 0 && (
        <p className="text-sm text-muted-foreground">No dish yet. The AI tags one when it can; you can also pick or type one.</p>
      )}

      {dishes.map(d => (
        <div key={d.position} className="space-y-1">
          <p className="flex items-start gap-2 text-sm">
            <UtensilsCrossed className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{d.name}{dishDetail(d) && <span className="text-muted-foreground"> · {dishDetail(d)}</span>}</span>
            {d.from === 'ai' && <AiBadge />}
          </p>
          <a href={tasteAtlasLink(d.name)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] underline">
            Look up on TasteAtlas <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          {open !== d.position && (
            <div className="flex flex-wrap gap-2">
              {d.from === 'ai' && (
                <Button type="button" size="sm" disabled={saving} onClick={() => save(() => keepFoodPhotoPlate(photo.id, d))}>
                  <Check className="h-3.5 w-3.5" /> Keep
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => startChoosing(d.position)}>{d.from === 'ai' ? 'Replace' : 'Change dish'}</Button>
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => save(() => removeFoodPhotoPlate(photo.id, d.position))}>Remove dish</Button>
            </div>
          )}
          {open === d.position && renderChoices()}
        </div>
      ))}

      {dishes.length === 0 && renderChoices()}
      {open !== null && open === nextPosition && dishes.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-medium">Another dish</p>
          {renderChoices()}
        </div>
      )}

      {open === null && (
        <div className="flex flex-wrap gap-2">
          {canAddDish(photo) && dishes.length > 0 && (
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => startChoosing(nextPosition)}>
              <Plus className="h-3.5 w-3.5" /> Add a dish
            </Button>
          )}
          {dishes.length > 0 && (
            <Button type="button" size="sm" variant="outline" disabled={asking || saving} onClick={() => ask(true)}>
              {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Look for more dishes
            </Button>
          )}
        </div>
      )}
    </section>
  )

  function renderChoices() {
    return (
      <div className="space-y-2">
        {saved === null ? (
          <p className="flex items-center gap-2 text-[12px] text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading suggestions…</p>
        ) : alternatives.length > 0 ? (
          <ul className="space-y-1.5" aria-label="Suggested dishes">
            {alternatives.map(s => (
              <li key={s.name}>
                <button
                  type="button"
                  disabled={saving || dishes.some(d => d.position === open && d.name.toLowerCase() === s.name.toLowerCase())}
                  onClick={() => save(() => setFoodPhotoPlate(photo.id, open, s, 'suggestion'))}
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
          <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); if (!ownDishError(text)) save(() => setFoodPhotoPlate(photo.id, open, { name: text }, 'own')) }}>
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
          <Button type="button" size="sm" variant="outline" disabled={asking || saving} onClick={() => ask(anySaved || dishes.length > 0)}>
            {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {alternatives.length ? 'Suggest again' : 'Suggest dishes'}
          </Button>
          {!typing && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setTyping(true)}>Type my own</Button>}
          {target !== null && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={cancel}>Cancel</Button>}
        </div>
        <p className="text-[12px] text-muted-foreground">Suggestions come from Google&apos;s Gemini and are seen only by you.</p>
      </div>
    )
  }
}
