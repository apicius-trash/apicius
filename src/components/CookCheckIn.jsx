import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Loader2, Star, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { checkInTitle, cooksToAsk } from '@/lib/cookDetection'
import { COMMENT_MAX, checkComment, socialErrorMessage } from '@/lib/social'
import { openRecipeId, OPEN_RECIPE_EVENT } from '@/hooks/useCookDetection'

// The check-in card (ADR 0014 point 3): "It looks like you cooked X. How was it?" with optional
// stars and comment, Yes / No / Not now. Several waiting: one card that steps through them.
// Not now or ✕ counts as shown (mark_cooks_shown); after 2 it stops asking (the cook still counts).
export default function CookCheckIn() {
  const { pathname } = useLocation()
  const [queue, setQueue] = useState([])
  const [snoozed, setSnoozed] = useState(false)
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_pending_cooks')
    if (error) return
    setQueue(cooksToAsk(data, { currentRecipeId: openRecipeId() }))
  }, [])

  useEffect(() => { if (!snoozed) load() }, [load, pathname, snoozed])
  useEffect(() => {
    const again = () => { if (!snoozed) load() }
    window.addEventListener('focus', again)
    window.addEventListener(OPEN_RECIPE_EVENT, again)
    return () => { window.removeEventListener('focus', again); window.removeEventListener(OPEN_RECIPE_EVENT, again) }
  }, [load, snoozed])

  if (snoozed || queue.length === 0) return null
  const cook = queue[0]
  const comment = text.trim() ? checkComment(text) : { ok: true, body: '' }

  function next() {
    setRating(0); setText('')
    setQueue(q => q.slice(1))
  }

  async function answer(yes) {
    if (yes && !comment.ok) return
    setBusy(true)
    const { error } = await supabase.rpc('answer_cook', {
      p_cook: cook.id, p_yes: yes, p_rating: yes && rating ? rating : null, p_comment: yes && comment.body ? comment.body : null,
    })
    setBusy(false)
    if (error) { toast.error(socialErrorMessage(error.message)); return }
    if (yes) toast.success('Thanks! Noted as cooked.')
    next()
  }

  async function notNow() {
    setSnoozed(true)
    await supabase.rpc('mark_cooks_shown', { p_cooks: queue.map(c => c.id) })
  }

  return (
    <div role="dialog" aria-labelledby="cook-checkin-title"
      className="fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[55] mx-auto max-w-sm rounded-[18px] border border-border bg-card p-4 text-card-foreground shadow-xl lg:inset-x-auto lg:bottom-6 lg:right-6">
      <div className="flex items-start gap-2">
        <h2 id="cook-checkin-title" className="flex-1 text-[15px] font-semibold leading-snug">
          {queue.length > 1 ? <>{checkInTitle(queue)} <span className="block font-normal text-muted-foreground">First: {cook.recipe_name}</span></> : checkInTitle([cook])}
        </h2>
        <button type="button" onClick={notNow} aria-label="Not now" className="rounded-full p-1 text-muted-foreground hover:bg-muted">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label="Rating (optional)">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? '' : 's'}`}
            onClick={() => setRating(r => (r === n ? 0 : n))} className="p-0.5">
            <Star className={`h-6 w-6 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'}`} />
          </button>
        ))}
        <span className="ml-2 text-xs text-muted-foreground">optional</span>
      </div>

      <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={COMMENT_MAX + 50}
        placeholder="Add a comment for everyone (optional)…" aria-label="Comment (optional)"
        className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
      {!comment.ok && <p className="text-xs text-destructive">{comment.message}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy || !comment.ok} onClick={() => answer(true)} className="rounded-full">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Yes, I cooked it
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => answer(false)} className="rounded-full">No</Button>
        <button type="button" onClick={notNow} className="ml-auto text-sm text-muted-foreground underline underline-offset-2">Not now</button>
      </div>
    </div>
  )
}
