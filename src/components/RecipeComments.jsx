import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import ReportItem from '@/components/ReportItem'
import PersonLink from '@/components/PersonLink'
import { useGroups } from '@/hooks/useGroups'
import { useRecipeComments } from '@/hooks/useRecipeComments'
import { COMMENT_MAX, EVERYONE, canDeleteComment, checkComment, commentThreadOptions } from '@/lib/social'

const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// Comments on the recipe page: "Everyone" (public to all users, 4 Dec 2026) or one of my groups
// (docs/adr/0011, step G5; seen only by that group). The author can delete a comment; in
// Everyone also the recipe's uploader or an admin, in a group also the group's creator.
export default function RecipeComments({ recipe }) {
  const { isAdmin } = useAuth()
  const { me, groups } = useGroups()
  const options = useMemo(() => commentThreadOptions(groups), [groups])
  const [thread, setThread] = useState(EVERYONE)
  useEffect(() => {
    // A group I left disappears from the list: back to Everyone.
    setThread(t => (options.some(o => o.value === t) ? t : EVERYONE))
  }, [options])
  const group = thread === EVERYONE ? null : groups.find(g => g.id === thread) ?? null
  const label = group?.name ?? 'Everyone'
  const { comments, error, add, remove, reload } = useRecipeComments(recipe.status === 'ready' ? recipe.id : null, thread)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const check = checkComment(text)

  if (recipe.status !== 'ready') return null

  async function post(e) {
    e.preventDefault()
    if (!check.ok) return
    setBusy(true)
    const message = await add(check.body)
    setBusy(false)
    if (message) toast.error(message)
    else setText('')
  }

  async function del(id) {
    const message = await remove(id)
    if (message) toast.error(message)
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Comments">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-[22px] font-bold">Comments</h2>
        {options.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Show</span>
            <select value={thread} onChange={(e) => setThread(e.target.value)}
              className="h-9 rounded-full border border-input bg-card px-3 text-sm font-semibold">
              {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        )}
      </div>

      <p className="text-[13px] text-muted-foreground">
        {group ? `Only people in ${group.name} see these.` : 'Everyone who uses the app sees these.'}
        {!group && groups.length === 0 && (
          <> For private comments, <Link to="/social" className="font-semibold text-primary-text underline">make a group</Link>.</>
        )}
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {comments === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{group ? `No comments in ${group.name} yet.` : 'No comments yet. Be the first.'}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map(c => (
            <li key={c.id} className="rounded-[14px] border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <p className="flex-1 text-sm"><PersonLink id={c.author} className="font-semibold">{c.by.display_name}</PersonLink> <span className="text-muted-foreground">· {when(c.created_at)}</span></p>
                {canDeleteComment(c, { me, thread, uploader: recipe.uploaded_by, isAdmin, groupCreator: group?.created_by }) && (
                  <button type="button" aria-label="Delete comment" onClick={() => del(c.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-line text-[15px]">{c.body}</p>
              {c.hidden_at && <p className="mt-1 text-[13px] font-semibold text-muted-foreground">Under review. Only you and the admins can see it.</p>}
              {thread === EVERYONE && <div className="mt-1.5"><ReportItem kind="comment" item={c} onReported={reload} /></div>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={post} className="flex flex-col gap-1.5">
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Comment for ${label}`}
          placeholder={group ? `Say something to ${group.name}…` : 'Add a comment for everyone…'}
          className="rounded-xl border border-input bg-card px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring" />
        <div className="flex items-center gap-3">
          <p className={`flex-1 text-xs ${check.ok || !text.trim() ? 'text-muted-foreground' : 'text-destructive'}`}>
            {check.ok || !text.trim() ? `${text.trim().length} / ${COMMENT_MAX}` : check.message}
          </p>
          <Button type="submit" disabled={busy || !check.ok} className="h-10 rounded-full px-4 font-semibold">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Post
          </Button>
        </div>
      </form>
    </section>
  )
}
