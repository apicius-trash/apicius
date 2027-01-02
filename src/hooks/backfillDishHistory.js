import { supabase } from '@/lib/supabase'

// Runs the admin backfill (backfill-dish-history Edge Function) until no recipe is left to do,
// or a round changes nothing. onProgress({ remaining }) after each round. Resolves
// { remaining, found } or { error } with a message to show.
export async function backfillDishHistory(onProgress = () => {}) {
  let remaining = Infinity
  let found = 0
  for (let round = 0; round < 300 && remaining > 0; round++) {
    const { data, error } = await supabase.functions.invoke('backfill-dish-history', { body: {} })
    if (error || typeof data?.remaining !== 'number') return { error: "Couldn't look up the histories. Try again." }
    remaining = data.remaining
    found += data.found
    onProgress({ remaining })
    if (data.updated === 0) break
  }
  return { remaining: remaining === Infinity ? 0 : remaining, found }
}

// Takes a wrong history off every recipe that has it. Resolves an error message, or null.
export async function removeDishHistory({ title, text }) {
  const { data, error } = await supabase.functions.invoke('backfill-dish-history', { body: { remove: { title, text } } })
  return error || typeof data?.removed !== 'number' ? "Couldn't remove it. Try again." : null
}
