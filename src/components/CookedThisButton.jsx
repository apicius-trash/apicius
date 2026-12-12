import { useState } from 'react'
import { ChefHat, Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useCookedThis } from '@/hooks/useCookedThis'
import { COMMENT_MAX, checkCookInput, cookSavedMessage } from '@/lib/cookedThis'

// "I cooked this" (docs/adr/0022): a tap logs a cook that counts as a Yes, with an optional rating and an
// optional comment for Everyone. A second tap the same day updates the day's cook instead of adding one.
export default function CookedThisButton({ recipe, onLogged }) {
  const { loggedToday, log } = useCookedThis(recipe.id)
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  if (recipe.status !== 'ready') return null
  const checked = checkCookInput({ rating: rating || null, comment: text })

  function close() { setOpen(false); setRating(0); setText(''); setMessage('') }

  async function save() {
    if (!checked.ok) { setMessage(checked.message); return }
    setBusy(true)
    const result = await log(checked.rating, checked.comment)
    setBusy(false)
    if (!result.ok) { setMessage(result.message); return }
    toast.success(cookSavedMessage({ rating: checked.rating, again: result.again }))
    close()
    onLogged?.()
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="h-11 self-start rounded-full px-5 font-semibold">
        <ChefHat className="h-4 w-4" aria-hidden="true" /> {loggedToday ? 'Update today’s cook' : 'I cooked this'}
      </Button>
      <Sheet open={open} onOpenChange={(o) => { if (!o) close() }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{loggedToday ? 'Update today’s cook' : 'I cooked this'}</SheetTitle>
            <SheetDescription>
              {loggedToday
                ? 'You already logged this recipe today. A new rating replaces the old one; a comment is added.'
                : 'This counts as a cook. Rating and comment are optional.'}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-6">
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating (optional)">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? '' : 's'}`}
                  onClick={() => setRating(r => (r === n ? 0 : n))} className="p-0.5">
                  <Star className={`h-8 w-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'}`} />
                </button>
              ))}
              <span className="ml-2 text-xs text-muted-foreground">optional</span>
            </div>
            <textarea rows={4} value={text} onChange={(e) => { setText(e.target.value); setMessage('') }} maxLength={COMMENT_MAX + 50}
              placeholder="Add a comment for everyone (optional)…" aria-label="Comment (optional)"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
            {(message || !checked.ok) && <p className="text-sm text-destructive" role="alert">{message || checked.message}</p>}
            <div className="flex gap-2">
              <Button type="button" className="h-11 rounded-full px-5" disabled={busy || !checked.ok} onClick={save}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} {loggedToday ? 'Update' : 'Log it'}
              </Button>
              <Button type="button" variant="outline" className="h-11 rounded-full px-5" disabled={busy} onClick={close}>Cancel</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
