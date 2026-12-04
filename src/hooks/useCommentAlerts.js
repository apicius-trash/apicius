import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// Comment alerts (4 Dec 2026): comments by others on recipes I added (my_comment_alerts()).
// The Social tab's badge counts the unseen ones; opening the Social tab marks them seen.

/** The unseen count, for the tab badge. Re-checked on page change, focus, and when marked seen. */
export function useUnseenCommentAlertCount() {
  const { session } = useAuth()
  const me = session?.user?.id
  const location = useLocation()
  const [count, setCount] = useState(0)

  const check = useCallback(async () => {
    if (!me) return
    const { data, error } = await supabase.rpc('my_unseen_comment_alert_count')
    setCount(error ? 0 : (data ?? 0))
  }, [me])

  useEffect(() => { check() }, [check, location.pathname])
  useEffect(() => {
    window.addEventListener('focus', check)
    window.addEventListener('hft-comment-alerts-seen', check)
    return () => {
      window.removeEventListener('focus', check)
      window.removeEventListener('hft-comment-alerts-seen', check)
    }
  }, [check])

  return count
}

/** The latest alerts (newest first, with is_new); marks them seen once loaded. */
export function useCommentAlerts() {
  const [alerts, setAlerts] = useState(null) // null while loading

  useEffect(() => {
    let live = true
    supabase.rpc('my_comment_alerts', { p_limit: 30 }).then(async ({ data, error }) => {
      if (!live) return
      setAlerts(error ? [] : (data ?? []))
      if (!error && data?.some(a => a.is_new)) {
        await supabase.rpc('mark_comment_alerts_seen')
        window.dispatchEvent(new Event('hft-comment-alerts-seen'))
      }
    })
    return () => { live = false }
  }, [])

  return alerts
}
