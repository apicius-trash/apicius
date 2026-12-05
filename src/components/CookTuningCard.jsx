import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { COOK_RULES, TUNING_MIN_ANSWERS, tuningTables, yesShareLabel } from '@/lib/cookDetection'
import { supabase } from '@/lib/supabase'

// Admin only (ADR 0014 point 8): how detected cooks were answered, per signal, for tuning
// COOK_RULES in src/lib/cookDetection.js. Totals only, from cook_tuning_report().
export default function CookTuningCard() {
  const [state, setState] = useState({ loading: true, tables: [], error: false })

  useEffect(() => {
    let cancelled = false
    supabase.rpc('cook_tuning_report').then(({ data, error }) => {
      if (!cancelled) setState({ loading: false, tables: error ? [] : tuningTables(data), error: Boolean(error) })
    })
    return () => { cancelled = true }
  }, [])

  const r = COOK_RULES
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Cook detection (admin)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <p className="text-muted-foreground">
          How detected cooks were answered in the check-in. Current rules: screen kept on for {r.wakeLockMinutes} min,
          or {r.visibleMinutes} min on screen with a tap or scroll in {r.minWindows} separate {r.windowMinutes}-minute windows;
          one per person per recipe per {r.cooldownHours} hours. Rows with fewer than {TUNING_MIN_ANSWERS} answers are too few to judge.
        </p>
        {state.loading && <p className="text-muted-foreground">Loading…</p>}
        {state.error && <p className="text-destructive">Couldn't load the report.</p>}
        {!state.loading && !state.error && state.tables.length === 0 && (
          <p className="text-muted-foreground">No cooks detected yet.</p>
        )}
        {state.tables.map(t => (
          <div key={t.signal} className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left tabular-nums">
              <caption className="mb-1.5 text-left font-semibold">{t.title}</caption>
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="py-1.5 pr-3 font-medium"></th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Cooks</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Yes</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">No</th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-medium">Not answered</th>
                  <th scope="col" className="py-1.5 text-right font-medium">Yes share</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map(row => (
                  <tr key={row.bucket} className="border-b border-border/60">
                    <th scope="row" className="py-1.5 pr-3 font-normal">{row.label}</th>
                    <td className="py-1.5 pr-3 text-right">{row.cooks}</td>
                    <td className="py-1.5 pr-3 text-right">{row.yes}</td>
                    <td className="py-1.5 pr-3 text-right">{row.no}</td>
                    <td className="py-1.5 pr-3 text-right">{row.unanswered}</td>
                    <td className={`py-1.5 text-right ${row.tooFew ? 'text-muted-foreground' : 'font-semibold'}`}>
                      {yesShareLabel(row.yesShare)}{row.tooFew && row.answered > 0 ? ' (too few)' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
