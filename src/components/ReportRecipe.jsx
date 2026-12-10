import { useState } from 'react'
import { Flag, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { notifyReport } from '@/hooks/notifyReport'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { REPORT_REASONS, canReport, reportErrorMessage } from '@/lib/reports'

// Report button on someone else's recipe (docs/adr/0017 rule 6). One report hides the recipe
// until an admin has looked at it, so the recipe closes after sending. Reports are made through
// report_recipe(), which allows ten a day and one per recipe.
export default function ReportRecipe({ recipe, onReported }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  if (!canReport(recipe, me)) return null

  async function send() {
    setBusy(true)
    const { error } = await supabase.rpc('report_recipe', { p_recipe: recipe.id, p_reason: reason })
    setBusy(false)
    if (error) { toast.error(reportErrorMessage(error.message)); return }
    notifyReport()
    toast.success('Reported. The recipe is hidden until an admin has looked at it.')
    setOpen(false)
    onReported?.()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive">
        <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Report this recipe
      </button>
    )
  }
  return (
    <fieldset className="space-y-2 rounded-[14px] border border-input bg-card p-3 text-sm">
      <legend className="px-1 font-semibold">Why are you reporting it?</legend>
      {REPORT_REASONS.map(r => (
        <label key={r.id} className="flex items-center gap-2">
          <input type="radio" name="report-reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="h-4 w-4 accent-primary" />
          {r.label}
        </label>
      ))}
      <p className="text-[12px] text-muted-foreground">One report hides the recipe for everyone until an admin decides. Only admins see your report.</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" className="h-9 rounded-full px-4" disabled={!reason || busy} onClick={send}>
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Send report
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-9 rounded-full px-4" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </fieldset>
  )
}
