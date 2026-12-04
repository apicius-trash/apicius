import { useEffect, useState } from 'react'
import { Check, Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { friendButtonView, friendshipAfterRequest, socialErrorMessage } from '@/lib/social'

// Friend request from a recipe (4 Dec 2026): next to the uploader of someone else's recipe.
// Reads friendship_with(user); "Add friend" / "Accept friend request" call request_friend_user(user).
export default function FriendButton({ userId }) {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setStatus(null)
    if (!userId) return undefined
    let live = true
    supabase.rpc('friendship_with', { p_user: userId }).then(({ data, error }) => {
      if (live) setStatus(error ? null : data)
    })
    return () => { live = false }
  }, [userId])

  const view = friendButtonView(status)
  if (!view.show) return null

  async function ask() {
    setBusy(true)
    const { data, error } = await supabase.rpc('request_friend_user', { p_user: userId })
    setBusy(false)
    if (error) { toast.error(socialErrorMessage(error.message)); return }
    const next = friendshipAfterRequest(data)
    setStatus(next)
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
