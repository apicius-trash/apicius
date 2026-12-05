import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'

// Settings → Privacy: "Let people find me by name" (on by default, decided 4 Dec 2026).
// Off hides you from the name search on Social (find_people); people can still add you by
// email, and your name still shows next to your recipes and comments.
export default function PrivacyCard() {
  const [findable, setFindable] = useState(null) // null while loading
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    supabase.rpc('am_findable').then(({ data, error }) => { if (live) setFindable(error ? true : data !== false) })
    return () => { live = false }
  }, [])

  async function toggle() {
    const next = !findable
    setBusy(true)
    const { error } = await supabase.rpc('set_findable', { p_on: next })
    setBusy(false)
    if (error) { toast.error("Couldn't change that. Try again."); return }
    setFindable(next)
    toast.success(next ? 'People can find you by name.' : 'People can no longer find you by name.')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Privacy</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span id="findable-label" className="font-medium">Let people find me by name</span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(findable)}
            aria-labelledby="findable-label"
            disabled={findable === null || busy}
            onClick={toggle}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${findable ? 'bg-primary' : 'bg-muted border border-border'}`}
          >
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-card shadow transition-all ${findable ? 'left-[calc(100%-1.625rem)]' : 'left-0.5'}`} />
          </button>
        </div>
        <p className="text-muted-foreground">
          When this is on, people using the app can find you by your name on the Social tab and send you a friend request.
          When it's off, they can still add you by your email. Your name always shows next to your recipes and comments.
        </p>
      </CardContent>
    </Card>
  )
}
