import { useState } from 'react'
import { Loader2, Pencil, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import ReportItem from '@/components/ReportItem'
import PersonLink from '@/components/PersonLink'
import { useGroups } from '@/hooks/useGroups'
import { usePhotoComments } from '@/hooks/usePhotoComments'
import { COMMENT_MAX, checkComment } from '@/lib/social'
import { canDeletePhotoComment, canEditPhotoComment, photoCommentMark } from '@/lib/photoComments'

const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// Comments on a food photo (docs/adr/0035): everyone who can see the photo reads and writes them.
// The author can edit or delete a comment; the photo's owner, an admin, or (on a group photo) the
// group's creator can delete it. Anyone else can report it. mine: the photo is mine.
export default function PhotoComments({ photo, mine = false }) {
  const { isAdmin } = useAuth()
  const { me, groups } = useGroups()
  const { comments, error, add, edit, remove, reload } = usePhotoComments(photo.visibility === 'only_me' ? null : photo.id)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null) // { id, text }
  const check = checkComment(text)
  const editCheck = editing ? checkComment(editing.text) : null
  const photoOwner = mine ? me : photo.owner_id
  const groupCreator = photo.visibility === 'group' ? groups.find(g => g.id === photo.group_id)?.created_by ?? null : null

  // Nobody else sees a photo that is only mine, so there is nobody to talk to.
  if (photo.visibility === 'only_me') return null

  async function post(e) {
    e.preventDefault()
    if (!check.ok) return
    setBusy(true)
    const message = await add(check.body)
    setBusy(false)
    if (message) toast.error(message)
    else setText('')
  }

  async function save(e) {
    e.preventDefault()
    if (!editCheck?.ok) return
    setBusy(true)
    const message = await edit(editing.id, editCheck.body)
    setBusy(false)
    if (message) toast.error(message)
    else setEditing(null)
  }

  async function del(id) {
    const message = await remove(id)
    if (message) toast.error(message)
  }

  return (
    <section className="space-y-3" aria-label="Comments">
      <h3 className="text-sm font-semibold">Comments</h3>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {comments === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No comments yet.</p>
      ) : (
        <ul className="space-y-2">
          {comments.map(c => {
            const mark = photoCommentMark(c)
            return (
              <li key={c.id} className="rounded-[14px] border border-border bg-card px-3 py-2.5">
                <div className="flex items-center gap-1">
                  <p className="flex-1 text-sm">
                    <PersonLink id={c.author} className="font-semibold">{c.by.display_name}</PersonLink>{' '}
                    <span className="text-muted-foreground">· {when(c.created_at)}{mark === 'edited' ? ' · edited' : ''}</span>
                  </p>
                  {canEditPhotoComment(c, me) && editing?.id !== c.id && (
                    <button type="button" aria-label="Edit comment" onClick={() => setEditing({ id: c.id, text: c.body })}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canDeletePhotoComment(c, { me, photoOwner, isAdmin, groupCreator }) && (
                    <button type="button" aria-label="Delete comment" onClick={() => del(c.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {editing?.id === c.id ? (
                  <form onSubmit={save} className="mt-1 flex flex-col gap-1.5">
                    <textarea rows={2} value={editing.text} onChange={(e) => setEditing({ id: c.id, text: e.target.value })} aria-label="Edit your comment"
                      className="rounded-xl border border-input bg-card px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring" autoFocus />
                    <div className="flex items-center gap-2">
                      <p className={`flex-1 text-xs ${editCheck.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
                        {editCheck.ok ? `${editing.text.trim().length} / ${COMMENT_MAX}` : editCheck.message}
                      </p>
                      <Button type="button" size="sm" variant="outline" className="h-9 rounded-full px-4" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
                      <Button type="submit" size="sm" className="h-9 rounded-full px-4" disabled={busy || !editCheck.ok}>
                        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-1 whitespace-pre-line text-[15px]">{c.body}</p>
                )}
                {mark === 'Under review' && <p className="mt-1 text-[13px] font-semibold text-muted-foreground">Under review. Only you and the admins can see it.</p>}
                <div className="mt-1"><ReportItem kind="photo_comment" item={c} onReported={reload} /></div>
              </li>
            )
          })}
        </ul>
      )}
      <form onSubmit={post} className="flex flex-col gap-1.5">
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="Comment on this photo"
          placeholder="Add a comment…"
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
