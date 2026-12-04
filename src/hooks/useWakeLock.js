import { useCallback, useEffect, useRef, useState } from 'react'
import { shouldReacquire, wakeLockSupported } from '@/lib/wakeLock'

// "Keep screen on" for the recipe page (4 Dec 2026). Off by default; released when the page
// unmounts (leaving the recipe) or the switch goes off; taken again when the tab is visible again.
export function useWakeLock() {
  const supported = typeof navigator !== 'undefined' && wakeLockSupported(navigator)
  const [on, setOn] = useState(false)
  const sentinel = useRef(null)

  const acquire = useCallback(async () => {
    try {
      const lock = await navigator.wakeLock.request('screen')
      sentinel.current = lock
      lock.addEventListener('release', () => { if (sentinel.current === lock) sentinel.current = null })
      return true
    } catch {
      return false // e.g. battery saver, or the page isn't visible
    }
  }, [])

  const release = useCallback(() => {
    const lock = sentinel.current
    sentinel.current = null
    lock?.release().catch(() => {})
  }, [])

  useEffect(() => {
    if (!supported) return undefined
    if (on) acquire().then(ok => { if (!ok) setOn(false) })
    else release()
    function onVisible() {
      if (shouldReacquire({ on, visible: document.visibilityState === 'visible', held: Boolean(sentinel.current) })) acquire()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [on, supported, acquire, release])

  useEffect(() => release, [release])

  return { supported, on, setOn }
}
