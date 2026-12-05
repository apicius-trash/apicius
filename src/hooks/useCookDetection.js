import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { COOK_RULES, cookFeatures, cookMethod, interactionWindows } from '@/lib/cookDetection'

// The recipe open on screen (so the check-in card doesn't ask about it while you're on it).
export const OPEN_RECIPE_EVENT = 'hft-open-recipe'
let openRecipe = null
export const openRecipeId = () => openRecipe

const TICK_MS = 15_000
const INTERACTION_EVERY_MS = 30_000 // one interaction time every 30 s is plenty for 5-minute windows

// Cooked counts (ADR 0014, step 1): silently notices when the recipe page is used for cooking and
// records one possible cook (record_possible_cook). Measures only on this page: visible time,
// time with "Keep screen on", and in which 5-minute windows there was a tap, scroll or key.
// Nothing is shown; nothing but the result and its numbers leaves the browser.
export function useCookDetection(recipeId, { wakeLockOn = false, inThisWeek = false, enabled = true } = {}) {
  const wake = useRef(wakeLockOn)
  useEffect(() => { wake.current = wakeLockOn }, [wakeLockOn])
  const week = useRef(inThisWeek)
  useEffect(() => { week.current = inThisWeek }, [inThisWeek])

  useEffect(() => {
    openRecipe = recipeId ?? null
    window.dispatchEvent(new Event(OPEN_RECIPE_EVENT))
    return () => { openRecipe = null; window.dispatchEvent(new Event(OPEN_RECIPE_EVENT)) }
  }, [recipeId])

  useEffect(() => {
    if (!enabled || !recipeId) return undefined
    let start = Date.now()
    let last = start
    let visibleMs = 0
    let wakeLockMs = 0
    let taps = []
    let done = false
    const phone = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

    function reset(now) { start = now; last = now; visibleMs = 0; wakeLockMs = 0; taps = [] }

    function onInteract() {
      const now = Date.now()
      if (!taps.length || now - taps[taps.length - 1] >= INTERACTION_EVERY_MS) taps.push(now)
    }

    async function tick() {
      if (done) return
      const now = Date.now()
      if (now - start > COOK_RULES.spanHours * 3_600_000) { reset(now); return }
      const step = Math.min(now - last, TICK_MS * 2) // a sleeping device doesn't count
      last = now
      if (document.visibilityState === 'visible') {
        visibleMs += step
        if (wake.current) wakeLockMs += step
      }
      const session = { visibleMs, wakeLockMs, windows: interactionWindows(taps, start) }
      const method = cookMethod(session)
      if (!method) return
      done = true
      const f = cookFeatures(session, { inThisWeek: week.current, phone })
      const { error } = await supabase.rpc('record_possible_cook', {
        p_recipe: recipeId, p_method: method, p_visible_minutes: f.visible_minutes, p_wake_lock_minutes: f.wake_lock_minutes,
        p_interaction_windows: f.interaction_windows, p_in_this_week: f.in_this_week, p_device: f.device,
      })
      if (error) console.warn('possible cook not recorded', error.message)
    }

    const timer = setInterval(tick, TICK_MS)
    const events = ['pointerdown', 'scroll', 'keydown', 'wheel']
    events.forEach(e => window.addEventListener(e, onInteract, { passive: true, capture: true }))
    return () => {
      clearInterval(timer)
      events.forEach(e => window.removeEventListener(e, onInteract, { capture: true }))
    }
  }, [recipeId, enabled])
}
