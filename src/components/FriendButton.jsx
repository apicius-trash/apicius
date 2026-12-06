import { useEffect, useState } from 'react'
import { Check, Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendButtonView, friendshipAfterRequest, socialErrorMessage } from '@/lib/social'
import { FRIENDS_CHANGED } from '@/hooks/useSocial'

// Friend request from a recipe (4 Dec 2026): next to the uploader of someone else's recipe.
// Reads friendship_with(user) unless initialStatus is given (search results already know it);
// "Add friend" / "Accept friend request" call request_friend_user(user), then onChange(status).
export default function FriendButton({ userId, initialStatus = null, onChange }) {
  const [status, setStatus] = useState(initialStatus)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setStatus(initialStatus)
    if (!userId || initialStatus) return undefined
    let live = true
    supabase.rpc('friendship_with', { p_user: userId }).then(({ data, error }) => {
      if (live) setStatus(error ? null : data)
    })
    return () => { live = false }
  }, [userId, initialStatus])

  const view = friendButtonView(status)
  if (!view.show) return null

  async function ask() {
    setBusy(true)
    const { data, error } = await supabase.rpc('request_friend_user', { p_user: userId })
    setBusy(false)
    if (error) { toast.error(socialErrorMessage(error.message)); return }
    const next = friendshipAfterRequest(data)
    setStatus(next)
    onChange?.(next)
    window.dispatchEvent(new Event(FRIENDS_CHANGED)) // the Social badge drops an accepted request
    toast.success(next === 'friends' ? 'You are now friends.' : 'Friend request sent.')
  }

  return (
    <button
      type="button"
      onClick={view.action ? ask : undefined}
      disabled={view.disabled || busy}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors ${
        view.action ? 'border-primary text-primary-text hover:bg-primary/10' : 'border-border text-muted-foreground'
      }`}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : status === 'friends' ? <Check className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
      {view.label}
    </button>
  )
}
