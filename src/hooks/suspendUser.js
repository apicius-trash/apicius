import { supabase } from '@/lib/supabase'
import { suspendErrorMessage } from '@/lib/suspensions'

// Suspends or lifts an account through the suspend-user Edge Function (admins only; docs/adr/0017,
// step f part 3b). Resolves null when it worked, otherwise a message to show the admin.
export async function suspendUser(userId, action, note = null) {
  const { error } = await supabase.functions.invoke('suspend-user', { body: { userId, action, note } })
  if (!error) return null
  let code
  try { code = (await error.context.json()).error } catch { /* no readable body */ }
  return suspendErrorMessage(code)
}
