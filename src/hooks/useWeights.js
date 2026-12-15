import { useState } from 'react'

const KEY = 'ingredientWeights'

// Whether estimated weights ("~120 g") show beside the ingredients (docs/adr/0026).
// Off unless switched on; kept on this device only.
export function useWeights() {
  const [on, setOnRaw] = useState(() => {
    try { return localStorage.getItem(KEY) === 'on' } catch { return false }
  })
  function setOn(next) {
    setOnRaw(next)
    try { localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* private mode: lasts until the page closes */ }
  }
  return [on, setOn]
}
