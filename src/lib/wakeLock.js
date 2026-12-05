// Keep the screen on while cooking (4 Dec 2026): the browser's Screen Wake Lock. The browser
// drops the lock whenever the page is hidden (another tab or app), so it is taken again when
// the page comes back if the switch is still on. Pure helpers; src/hooks/useWakeLock.js uses them.

/** Whether this browser can keep the screen on. */
export function wakeLockSupported(nav) {
  return typeof nav?.wakeLock?.request === 'function'
}

/** Take the lock again: switched on, page visible, and no lock held. */
export function shouldReacquire({ on, visible, held }) {
  return Boolean(on && visible && !held)
}
