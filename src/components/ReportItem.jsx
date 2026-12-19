import { useState } from 'react'
import { Flag, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { notifyReport } from '@/hooks/notifyReport'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { canReportComment, canReportPhoto, reportErrorMessage, reportReasonsFor } from '@/lib/reports'

// Report button on someone else's food photo, public comment or photo comment (docs/adr/0017 rule 6, step f
// part 2). One report hides the item until an admin has looked at it. Reports go through
// report_food_photo() / report_recipe_comment(): one per item, ten a day in total with recipe reports.
const KINDS = {
  photo: { rpc: 'report_food_photo', arg: 'p_photo', noun: 'photo', can: canReportPhoto },
  comment: { rpc: 'report_recipe_comment', arg: 'p_comment', noun: 'comment', can: canReportComment },
  photo_comment: { rpc: 'report_food_photo_comment', arg: 'p_comment', noun: 'comment', reasons: 'comment', can: canReportComment },
  cook_photo: { rpc: 'report_cook_photo', arg: 'p_photo', noun: 'photo', reasons: 'photo', can: canReportPhoto },
}

export default function ReportItem({ kind, item, onReported }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const k = KINDS[kind]
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  if (!k || !k.can(item, me)) return null

  async function send() {
    setBusy(true)
    const { error } = await supabase.rpc(k.rpc, { [k.arg]: item.id, p_reason: reason })
    setBusy(false)
    if (error) { toast.error(reportErrorMessage(error.message, k.noun)); return }
    notifyReport()
    toast.success(`Reported. The ${k.noun} is hidden until an admin has looked at it.`)
    setOpen(false)
    setReason('')
    onReported?.()
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive">
        <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Report this {k.noun}
      </button>
    )
  }
  const name = `report-reason-${kind}-${item.id}`
  return (
    <fieldset className="space-y-2 rounded-[14px] border border-input bg-card p-3 text-sm">
      <legend className="px-1 font-semibold">Why are you reporting it?</legend>
      {reportReasonsFor(k.reasons ?? kind).map(r => (
        <label key={r.id} className="flex items-center gap-2">
          <input type="radio" name={name} value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="h-4 w-4 accent-primary" />
          {r.label}
        </label>
      ))}
      <p className="text-[12px] text-muted-foreground">One report hides the {k.noun} for everyone until an admin decides. Only admins see your report.</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" className="h-9 rounded-full px-4" disabled={!reason || busy} onClick={send}>
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Send report
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-9 rounded-full px-4" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </fieldset>
  )
}
