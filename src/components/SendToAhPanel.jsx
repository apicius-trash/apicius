import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Send, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isPossibleDoubleSend, countsAsNewOrder, DOUBLE_SEND_DAYS } from '@/lib/orderGuard'

const ACTION_WORDS = { add: 'added', increase: 'raised', untick: 'unticked' }
const STATUS = {
  done: { icon: CheckCircle2, className: 'text-secondary', text: 'Sent to your AH list.' },
  partial: { icon: AlertTriangle, className: 'text-destructive', text: 'Partly sent: some items did not reach AH.' },
  failed: { icon: XCircle, className: 'text-destructive', text: 'Nothing reached AH.' },
}
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

function Result({ result }) {
  const status = STATUS[result.status] ?? STATUS.failed
  const Icon = status.icon
  const written = result.lines.filter(l => l.outcome === 'written')
  const already = result.lines.filter(l => l.outcome === 'already_enough')
  const failed = result.lines.filter(l => l.outcome === 'failed')

  return (
    <div className="space-y-3 rounded-[18px] border border-border bg-banner p-5">
      <p className={`flex items-center gap-2 text-base font-semibold ${status.className}`}>
        <Icon className="h-5 w-5" /> {status.text}
      </p>
      {written.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Changed on AH · {written.length}</p>
          <ul className="mt-1 space-y-0.5">
            {written.map((l, i) => <li key={i}>{l.text} <span className="text-muted-foreground">· {ACTION_WORDS[l.action] ?? l.action} to {l.to}</span></li>)}
          </ul>
        </div>
      )}
      {failed.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-destructive">Not sent · {failed.length}</p>
          <ul className="mt-1 space-y-0.5">
            {failed.map((l, i) => <li key={i}>{l.text} <span className="text-muted-foreground">· still due next time</span></li>)}
          </ul>
        </div>
      )}
      {already.length > 0 && (
        <p className="text-muted-foreground">Already on your AH list: {already.map(l => l.text).join(', ')}.</p>
      )}
      <p className="text-xs text-muted-foreground">
        {count(result.staplesUpdated, 'staple')} marked as bought. Pick a time slot and pay in the AH app. Refresh the preview to see the list as it is now.
      </p>
    </div>
  )
}

// "Send to AH list" under this week's preview (rollout phase 6). Shown to the household owner
// once the household's send_enabled switch is on; everyone else sees why it isn't there.
// Sending asks for a confirmation first, then shows what happened per line and leaves the
// preview as it was (Refresh shows the list as it is now).
export default function SendToAhPanel({ weekPreview }) {
  const { preview, canSend, isOwner, sendSwitchedOn, sendPlan, send, sending, sendResult, sendError, loading, lastSentAt } = weekPreview
  const [confirming, setConfirming] = useState(false)
  const [answer, setAnswer] = useState('same') // "Is this a new order?": the safe answer is the default (ADR 0024)

  if (!preview) return null
  if (!sendSwitchedOn) {
    return <p className="text-xs text-muted-foreground">Sending to AH is switched on after the dry run. Until then, add the items in the AH app yourself.</p>
  }
  if (!isOwner) {
    return <p className="text-xs text-muted-foreground">For now only the household owner can send this to AH.</p>
  }
  if (sendResult) return <Result result={sendResult} />

  const changes = preview.changes.length
  const tooMany = sendPlan.notSent
  // A second send within a few days of the last one may be the same order again.
  const askNewOrder = isPossibleDoubleSend(lastSentAt, new Date())
  const lastSentText = lastSentAt ? new Date(lastSentAt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) : ''

  return (
    <div className="space-y-3 rounded-[18px] border border-border bg-banner p-5">
      {sendError && <p className="text-destructive">{sendError}</p>}
      {tooMany.length > 0 && (
        <p className="text-destructive">
          Left out, more than 20 packs: {tooMany.map(l => `${l.text} (${l.quantity})`).join(', ')}. Add those in the AH app.
        </p>
      )}
      {!sendPlan.request ? (
        <p className="text-muted-foreground">Nothing to send this week.</p>
      ) : confirming ? (
        <>
          <p>
            <span className="font-medium">Send to your AH list?</span>{' '}
            {changes === 0
              ? 'Your AH list already has everything; this only marks the staples as bought.'
              : `This changes ${count(changes, 'item')} on your AH list.`}{' '}
            Nothing is removed or lowered. You still pick a time slot and pay in the AH app.
          </p>
          {askNewOrder && (
            <fieldset className="space-y-2 rounded-[14px] bg-muted p-3">
              <legend className="px-1 text-[13px] font-semibold">
                You already sent an order on {lastSentText} (less than {DOUBLE_SEND_DAYS} days ago). Is this a new order?
              </legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="new-order" className="mt-1" checked={answer === 'new'} onChange={() => setAnswer('new')} />
                <span><strong>Yes, a new order.</strong> Staples count it as one more order.</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="new-order" className="mt-1" checked={answer === 'same'} onChange={() => setAnswer('same')} />
                <span><strong>No, I am updating the same order.</strong> The staples are not counted again.</span>
              </label>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 rounded-full bg-secondary px-5 font-bold text-secondary-foreground hover:bg-secondary/90" disabled={sending || !canSend} onClick={async () => { await send({ newOrder: !askNewOrder || countsAsNewOrder(answer) }); setConfirming(false); setAnswer('same') }}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send now
            </Button>
            <Button variant="outline" className="h-11 rounded-full px-5 font-semibold" disabled={sending} onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base">Happy with this? Send it to your AH list.</p>
          <Button className="h-[52px] rounded-[14px] bg-secondary px-6 text-base font-bold text-secondary-foreground hover:bg-secondary/90" disabled={loading || !canSend} onClick={() => setConfirming(true)}>
            <Send className="h-4 w-4" /> Send to AH list
          </Button>
        </div>
      )}
    </div>
  )
}
