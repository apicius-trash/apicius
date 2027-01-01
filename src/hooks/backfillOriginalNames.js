import { supabase } from '@/lib/supabase'

const MAX_FAILED = 200 // the function takes at most this many ids to skip
const MAX_BAD_ROUNDS = 3 // rounds in a row where every recipe failed: Gemini is probably down

// Runs the admin backfill (backfill-original-names Edge Function) a few recipes at a time, until every recipe was
// tried once. Recipes that failed are skipped for the rest of this run and stay for the next one.
// onProgress({ remaining }) after each round. Resolves { found, renamed, remaining } or { error } with a message.
export async function backfillOriginalNames(onProgress = () => {}) {
  const skip = []
  let found = 0
  let renamed = 0
  let remaining = 0
  let badRounds = 0
  for (let round = 0; round < 2000; round++) {
    const { data, error } = await supabase.functions.invoke('backfill-original-names', { body: { skip } })
    if (error || typeof data?.remaining !== 'number') {
      return { error: `Stopped early. ${found} original names were added; run it again for the rest.` }
    }
    found += data.found
    renamed += data.renamed
    remaining = data.remaining
    skip.push(...data.failed)
    onProgress({ remaining })
    badRounds = data.asked > 0 && data.failed.length === data.asked ? badRounds + 1 : 0
    if (data.asked === 0 || badRounds >= MAX_BAD_ROUNDS || skip.length >= MAX_FAILED) break
  }
  return { found, renamed, remaining }
}
