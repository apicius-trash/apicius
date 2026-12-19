import { useNavigate } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useCommentAlerts } from '@/hooks/useCommentAlerts'
import { commentAlertView } from '@/lib/photoComments'

const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// "Comments on your recipes and photos" on the Social tab (4 Dec 2026): the last 30 days, newest first;
// new ones have a red dot (they count as seen once shown). Tapping one opens the recipe or the photo.
export default function CommentAlertsCard() {
  const navigate = useNavigate()
  const alerts = useCommentAlerts()
  if (!alerts?.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[22px]">Comments on your recipes and photos</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {alerts.map(a => {
            const t = commentAlertView(a)
            return (
              <li key={a.id}>
                <button type="button" onClick={() => navigate(t.to, { state: t.state })}
                  className="flex w-full items-start gap-3 py-3 text-left hover:bg-accent/40">
                  <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {a.is_new && <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" aria-label="New" />}
                      <span className="truncate">{t.title}</span>
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">“{t.preview}”</span>
                    <span className="block text-xs text-muted-foreground">{t.where} · {when(a.created_at)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
