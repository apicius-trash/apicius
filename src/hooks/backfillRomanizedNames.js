import { supabase } from '@/lib/supabase'

// Runs the admin backfill (backfill-romanized-names Edge Function) until no recipe is left to
// do, or a round changes nothing. onProgress({ remaining }) after each round. Resolves
// { remaining } or { error } with a message to show.
export async function backfillRomanizedNames(onProgress = () => {}) {
  let remaining = Infinity
  for (let round = 0; round < 100 && remaining > 0; round++) {
    const { data, error } = await supabase.functions.invoke('backfill-romanized-names', { body: {} })
    if (error || typeof data?.remaining !== 'number') return { error: "Couldn't add the spellings. Try again." }
    remaining = data.remaining
    onProgress({ remaining })
    if (data.updated === 0) break
  }
  return { remaining: remaining === Infinity ? 0 : remaining }
}
