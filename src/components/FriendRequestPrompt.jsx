import { useState } from 'react'
import { toast } from 'sonner'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/hooks/useSocial'
import { nextRequestToShow } from '@/lib/friendPrompt'

// "Someone wants to be your friend": a dialog when the app opens and a friend request is waiting,
// one request at a time. "Not now" only closes it for this visit; the request stays waiting
// (and still counts on the Social tab's red badge). "Decline" removes the request (the sender is
// not told, as on the Social tab). Not live: it looks when the app opens.
export default function FriendRequestPrompt() {
  const { incoming, loading, answerRequest } = useSocial()
  const [dismissed, setDismissed] = useState(() => new Set())
  const [busy, setBusy] = useState(null) // 'accept' | 'decline' | null
  const request = loading ? null : nextRequestToShow(incoming, dismissed)
  if (!request) return null

  const notNow = () => setDismissed(prev => new Set(prev).add(request.id))

  async function answer(accept) {
    setBusy(accept ? 'accept' : 'decline')
    const { message } = await answerRequest(request.id, accept)
    setBusy(null)
    if (message) toast.error(message)
    else if (accept) toast.success(`You and ${request.display_name} are now friends`)
    else toast.success('Request declined')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="friend-request-title" className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl">
        <div className="flex items-center gap-3">
          {request.avatar_url
            ? <img src={request.avatar_url} alt="" referrerPolicy="no-referrer" className="h-12 w-12 rounded-full object-cover" />
            : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary-text"><UserPlus className="h-6 w-6" aria-hidden="true" /></span>}
          <h2 id="friend-request-title" className="font-display text-lg font-bold">{request.display_name} wants to be your friend</h2>
        </div>
        <div className="mt-6 flex gap-2">
          <Button onClick={() => answer(true)} disabled={busy !== null} className="min-h-11 flex-1">{busy === 'accept' ? 'Accepting…' : 'Accept'}</Button>
          <Button variant="outline" onClick={notNow} disabled={busy !== null} className="min-h-11 flex-1">Not now</Button>
        </div>
        <button type="button" onClick={() => answer(false)} disabled={busy !== null}
          className="mt-3 min-h-11 w-full rounded-md text-sm font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive disabled:opacity-60">
          {busy === 'decline' ? 'Declining…' : 'Decline request'}
        </button>
      </div>
    </div>
  )
}
