import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { TERMS_VERSION, needsTerms } from '@/lib/terms'

// The short version of the terms, here and on the sign-in page.
export const TERMS_SUMMARY = [
  'Collect recipes from PDFs, links and cookbook photos, plan the week and get one shopping list.',
  'Optionally send the list to your Albert Heijn account, and share recipes and food photos with friends.',
  'The recipe catalogue is shared with everyone who uses the app.',
  'Only add recipes, pages and photos you have the right to share. No copyrighted material you may not share.',
]

// Asks once for the current terms (src/lib/terms.js) before the app can be used. If the
// check itself fails (offline, or the server not updated yet) it doesn't block the app.
export default function TermsGate({ children }) {
  const [accepted, setAccepted] = useState('loading')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    supabase.rpc('my_terms').then(({ data, error }) => {
      if (!live) return
      if (error) { console.warn('terms check failed', error.message); setAccepted(TERMS_VERSION); return }
      setAccepted(data ?? null)
    })
    return () => { live = false }
  }, [])

  async function accept() {
    setBusy(true)
    const { error } = await supabase.rpc('accept_terms', { p_version: TERMS_VERSION })
    setBusy(false)
    if (error) { toast.error('Could not save that. Try again.'); return }
    setAccepted(TERMS_VERSION)
  }

  if (!needsTerms(accepted)) return children
  if (accepted === 'loading') return children
  return (
    <>
      {children}
      <div role="dialog" aria-modal="true" aria-labelledby="terms-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-md space-y-4 rounded-[22px] border border-border bg-card p-6 text-card-foreground shadow-xl">
          <h2 id="terms-title" className="text-xl font-bold">{accepted ? 'Our terms have changed' : 'Before you start'}</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {TERMS_SUMMARY.map(line => <li key={line}>{line}</li>)}
          </ul>
          <p className="text-sm">
            Read the full <Link to="/terms" target="_blank" className="underline">Terms of use</Link> and{' '}
            <Link to="/privacy" target="_blank" className="underline">Privacy Policy</Link>.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>I have read and agree to the Terms of use.</span>
          </label>
          <Button onClick={accept} disabled={!agree || busy} className="h-11 w-full rounded-full font-semibold">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Continue
          </Button>
        </div>
      </div>
    </>
  )
}
