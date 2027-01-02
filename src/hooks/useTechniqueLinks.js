import { useState } from 'react'

const KEY = 'stepTechniques'

// Whether technique words are linked in the steps (docs/adr/0040). On unless switched off; kept on this device only.
export function useTechniqueLinks() {
  const [on, setOnRaw] = useState(() => {
    try { return localStorage.getItem(KEY) !== 'off' } catch { return true }
  })
  function setOn(next) {
    setOnRaw(next)
    try { localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* private mode: lasts until the page closes */ }
  }
  return [on, setOn]
}
