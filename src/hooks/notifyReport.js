import { supabase } from '@/lib/supabase'

// Tells the admins by email that something was reported (notify-report Edge Function, ADR 0017
// step f part 3). Called right after a report succeeds. The report is already saved and hidden, so a
// failure here changes nothing for the person: the function retries the unsent report at their next one.
export function notifyReport() {
  return supabase.functions.invoke('notify-report', { body: {} }).catch(() => {})
}
