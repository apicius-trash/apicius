import { UserCheck } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useFriendAlerts } from '@/hooks/useFriendAlerts'
import { friendAlertText } from '@/lib/social'

const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// "New friends" on the Social tab (6 Dec 2026): who accepted my friend request or joined from my
// invite, in the last 30 days; new ones have a red dot (seen once shown). Tapping one scrolls to
// the Friends list.
export default function FriendAlertsCard() {
  const alerts = useFriendAlerts()
  if (!alerts?.length) return null
  const toFriends = () => document.getElementById('friends')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[22px]">New friends</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {alerts.map(a => (
            <li key={a.friend_id}>
              <button type="button" onClick={toFriends} className="flex w-full items-start gap-3 py-3 text-left hover:bg-accent/40">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {a.is_new && <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" aria-label="New" />}
                    <span className="truncate">{friendAlertText(a)}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">{when(a.created_at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
