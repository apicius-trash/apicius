import { useState } from 'react'

const KEY = 'stepIngredientColors'

// Whether ingredient names are colored in the steps (docs/adr/0025). On unless switched off;
// kept on this device only.
export function useStepColors() {
  const [on, setOnRaw] = useState(() => {
    try { return localStorage.getItem(KEY) !== 'off' } catch { return true }
  })
  function setOn(next) {
    setOnRaw(next)
    try { localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* private mode: lasts until the page closes */ }
  }
  return [on, setOn]
}
