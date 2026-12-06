import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// Friend accepted alerts (6 Dec 2026): someone accepted my friend request, or joined from my
// invite (my_friend_alerts()). The Social tab's badge counts the unseen ones; opening the
// Social tab marks them seen.
const SEEN = 'hft-friend-alerts-seen'

/** The unseen count, for the tab badge. Re-checked on page change, focus, and when marked seen. */
export function useUnseenFriendAlertCount() {
  const { session } = useAuth()
  const me = session?.user?.id
  const location = useLocation()
  const [count, setCount] = useState(0)

  const check = useCallback(async () => {
    if (!me) return
    const { data, error } = await supabase.rpc('my_unseen_friend_alert_count')
    setCount(error ? 0 : (data ?? 0))
  }, [me])

  useEffect(() => { check() }, [check, location.pathname])
  useEffect(() => {
    window.addEventListener('focus', check)
    window.addEventListener(SEEN, check)
    return () => {
      window.removeEventListener('focus', check)
      window.removeEventListener(SEEN, check)
    }
  }, [check])

  return count
}

/** The latest alerts (newest first, with is_new); marks them seen once loaded. */
export function useFriendAlerts() {
  const [alerts, setAlerts] = useState(null) // null while loading

  useEffect(() => {
    let live = true
    supabase.rpc('my_friend_alerts').then(async ({ data, error }) => {
      if (!live) return
      setAlerts(error ? [] : (data ?? []))
      if (!error && data?.some(a => a.is_new)) {
        await supabase.rpc('mark_friend_alerts_seen')
        window.dispatchEvent(new Event(SEEN))
      }
    })
    return () => { live = false }
  }, [])

  return alerts
}
