import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Link2, Loader2, Send, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/hooks/useSocial'
import { useGroups } from '@/hooks/useGroups'
import { shareRecipe } from '@/hooks/useShares'
import { useRecipeLink } from '@/hooks/useRecipeLink'
import { useSwapFill } from '@/hooks/useRecipeSwaps'
import { missingSwapText, swapFillProgressText } from '@/lib/proteinSwap'
import { SHARE_NOTE_MAX, SHARE_RECIPIENTS_MAX, checkShareNote, shareRecipients } from '@/lib/social'
import { shareLinkAddress, linkExpiryText } from '@/lib/shareLink'

// "Share" on the recipe page: pick friends and/or groups (docs/adr/0011), add an optional note, send. A share is a
// recommendation (friends can already see every recipe) and includes only the recipe and
// its PDF, never a shopping list or AH data.
export default function SharePanel({ recipe, onClose }) {
  const { me, friends, loading } = useSocial()
  const { groups, loading: groupsLoading } = useGroups()
  const [picked, setPicked] = useState([])
  const [pickedGroups, setPickedGroups] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const noteCheck = checkShareNote(note)

  const toggle = (id) => setPicked(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))
  const toggleGroup = (id) => setPickedGroups(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))
  const recipients = shareRecipients({ me, friendIds: picked, groupIds: pickedGroups, groups })
  const tooMany = recipients.length > SHARE_RECIPIENTS_MAX

  async function send() {
    if (!noteCheck.ok || recipients.length === 0 || tooMany) return
    setBusy(true)
    const message = await shareRecipe(recipe.id, picked, pickedGroups, noteCheck.note)
    setBusy(false)
    if (message) { toast.error(message); return }
    const names = [
      ...groups.filter(g => pickedGroups.includes(g.id)).map(g => g.name),
      ...friends.filter(f => picked.includes(f.id)).map(f => f.display_name),
    ]
    toast.success(`Shared with ${names.join(', ')}`)
    onClose()
  }

  return (
    <div className="flex flex-col gap-4 rounded-[18px] border border-border bg-banner p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[22px] font-bold">Share this recipe</h2>
        <button type="button" onClick={onClose} aria-label="Close sharing" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent">
          <X className="h-4 w-4" />
        </button>
      </div>

      {loading || groupsLoading ? (
        <p className="text-sm text-muted-foreground">Loading friends…</p>
      ) : friends.length === 0 && groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You have no friends in the app yet. <Link to="/social" className="font-semibold text-primary-text underline">Invite or add someone on the Social tab.</Link>
        </p>
      ) : (
        <>
          {groups.length > 0 && (
            <div role="group" aria-label="Share with a group" className="flex flex-wrap gap-2">
              {groups.map(g => {
                const on = pickedGroups.includes(g.id)
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleGroup(g.id)}
                    className={`flex h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors ${
                      on ? 'border-foreground bg-foreground text-background' : 'border-input bg-card hover:bg-accent'
                    }`}
                  >
                    {on ? <Check className="h-4 w-4" aria-hidden="true" /> : <Users className="h-4 w-4" aria-hidden="true" />} {g.name}
                    <span className="text-[13px] opacity-70">· {g.members.length - 1}</span>
                  </button>
                )
              })}
            </div>
          )}
          <div role="group" aria-label="Share with" className="flex flex-wrap gap-2">
            {friends.map(f => {
              const on = picked.includes(f.id)
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(f.id)}
                  className={`flex h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors ${
                    on ? 'border-foreground bg-foreground text-background' : 'border-input bg-card hover:bg-accent'
                  }`}
                >
                  {on && <Check className="h-4 w-4" aria-hidden="true" />} {f.display_name}
                </button>
              )
            })}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="share-note" className="text-sm font-medium">Note (optional)</label>
            <textarea
              id="share-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Doubled the garlic. Worth it."
              className="rounded-xl border border-input bg-card px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring"
            />
            <p className={`text-xs ${noteCheck.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
              {noteCheck.ok ? `${note.trim().length} / ${SHARE_NOTE_MAX}` : noteCheck.message}
            </p>
          </div>
          <p className="text-[13px] text-muted-foreground">
            {tooMany ? `That's ${recipients.length} people; one share can reach ${SHARE_RECIPIENTS_MAX}. ` : ''}
            They see the recipe, never your shopping list or AH order.
          </p>
          <div className="flex gap-2">
            <Button onClick={send} disabled={busy || recipients.length === 0 || tooMany || !noteCheck.ok} className="h-11 rounded-full px-5 font-semibold">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Share{recipients.length > 1 ? ` with ${recipients.length} people` : ''}
            </Button>
            <Button variant="ghost" onClick={onClose} className="h-11 rounded-full px-5">Cancel</Button>
          </div>
        </>
      )}
      <LinkSection recipe={recipe} />
    </div>
  )
}

// A link for people who aren't in the app yet (docs/adr/0020): anyone with it sees this recipe, read-only,
// for 30 days, and can ask for an invite from you. You can stop it at any time.
function LinkSection({ recipe }) {
  const recipeId = recipe.id
  const { link, loading, busy, create, revoke } = useRecipeLink(recipeId)
  const address = link ? shareLinkAddress(window.location.origin, link.token) : ''

  async function make() {
    const message = await create()
    if (message) toast.error(message)
  }
  async function stop() {
    const message = await revoke()
    if (message) toast.error(message)
    else toast.success('Link stopped')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy. Select the link and copy it.')
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <h3 className="flex items-center gap-1.5 text-[15px] font-semibold"><Link2 className="h-4 w-4" aria-hidden="true" /> Share with a link</h3>
      <p className="text-[13px] text-muted-foreground">
        Anyone with the link can see this recipe and its photo, without an account. The page doesn&apos;t show your name,
        but if someone asks to join from it, your invitation email does. It works for 30 days and you can stop it any time.
      </p>
      {loading ? null : link ? (
        <>
          <div className="flex gap-2">
            <input
              readOnly
              aria-label="Share link"
              value={address}
              onFocus={(e) => e.target.select()}
              className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm"
            />
            <Button onClick={copy} className="h-11 rounded-full px-4 font-semibold"><Copy className="h-4 w-4" /> Copy</Button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{linkExpiryText(link.expires_at)}</span>
            <Button variant="ghost" onClick={stop} disabled={busy} className="h-9 rounded-full px-4 text-destructive">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Stop this link
            </Button>
          </div>
          <SwapOptionsFill recipe={recipe} />
        </>
      ) : (
        <div>
          <Button variant="outline" onClick={make} disabled={busy} className="h-11 rounded-full px-5 font-semibold">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Create link
          </Button>
        </div>
      )}
    </div>
  )
}

// Swap options on the link page (docs/adr/0029): visitors can only switch between options that are already saved,
// so the sharer can create the missing ones here. They are written by Gemini and count toward the daily limit.
function SwapOptionsFill({ recipe }) {
  const { diet, missing, loaded, progress, error, fill } = useSwapFill(recipe)
  if (!loaded || !diet || (missing.length === 0 && !error)) return null
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
      <p className="text-[13px] text-muted-foreground">
        People with the link can switch between this recipe&apos;s saved swap options (vegetarian, vegan, half and half).
        Still missing: {missingSwapText(missing, diet)}.
      </p>
      <div>
        <Button variant="outline" onClick={fill} disabled={progress != null} className="h-11 rounded-full px-5 font-semibold">
          {progress != null && <Loader2 className="h-4 w-4 animate-spin" />}
          {progress != null ? swapFillProgressText(progress.index, progress.total, progress.family, diet) : 'Add the missing swap options'}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <p className="text-xs text-muted-foreground">Options are written by Gemini, take a little while and count toward your daily limit.</p>
    </div>
  )
}
