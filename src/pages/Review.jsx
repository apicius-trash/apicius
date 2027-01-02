import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Check, CirclePause, ExternalLink, Loader2, ShieldAlert, Trash2, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { photoReviewQueue, reviewQueue, uploadKind } from '@/lib/uploadReview'
import { reportReasonCounts } from '@/lib/reports'
import { canOfferSuspend } from '@/lib/suspensions'
import { suspendUser } from '@/hooks/suspendUser'
import { backfillCourses } from '@/hooks/backfillCourses'
import { backfillIngredientOrder } from '@/hooks/backfillIngredientOrder'
import { backfillIngredientWeights } from '@/hooks/backfillIngredientWeights'
import { backfillRecipeDiet } from '@/hooks/backfillRecipeDiet'
import { backfillOriginalNames } from '@/hooks/backfillOriginalNames'
import { backfillRomanizedNames } from '@/hooks/backfillRomanizedNames'
import { backfillDishHistory, removeDishHistory } from '@/hooks/backfillDishHistory'
import { needsRomanized } from '@/lib/originalName'
import { cleanReviewNote } from '../../supabase/functions/_shared/moderation.ts'

// Admins only (docs/adr/0017-moderating-uploads.md): the uploads Gemini flagged, and those an
// admin put on hold. The database lets only admins read them and decide on them; this page
// just lists them.

const CONFIRM = {
  approve: 'Approve this upload? It is read again without the content checks and, if it is a recipe, everyone can see it.',
  remove: 'Remove this upload? Its files are deleted now and the uploader is told it broke the terms of use.',
  hold: 'Put this upload on hold? Its files are kept and only admins can see it. The uploader still sees "Under review".',
}
const DONE = { approve: 'Approved: reading it again.', remove: 'Upload removed.', hold: 'Upload on hold.' }
const STATUS_AFTER = { approve: 'pending', remove: 'rejected', hold: 'held', keep: 'ready' }
// A recipe held because someone reported it (ADR 0017 rule 6): keep it, or remove it.
const REPORT_CONFIRM = {
  keep: 'Keep this recipe? It is visible to everyone again.',
  remove: 'Remove this recipe? Its files are deleted now and the uploader is told it broke the terms of use.',
}
const REPORT_DONE = { keep: 'Recipe kept.', remove: 'Recipe removed.' }

const SUSPEND_CONFIRM = 'Remove this and suspend the person who added it? They cannot sign in, and everything they added is hidden from other people, until you lift the suspension here. They are not emailed.'

// Runs after the remove decision has been saved. Resolves a toast message for the admin.
async function suspendAfterRemove(userId, note, doneText) {
  const problem = await suspendUser(userId, 'suspend', note)
  return problem ? { ok: false, text: `${doneText} But could not suspend: ${problem}` } : { ok: true, text: `${doneText} The person is suspended.` }
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function ReviewItem({ recipe, uploader, reports, busy, canSuspend, onOpen, onDecide }) {
  const held = recipe.status === 'held'
  const reported = Boolean(recipe.reported_at)
  const canOpen = recipe.storage_path || recipe.page_photos?.length > 0 || recipe.cover_path || recipe.page_images?.length > 0
  const when = recipe.processing_completed_at ? dateFormat.format(new Date(recipe.processing_completed_at)) : null
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <ShieldAlert className={`h-5 w-5 shrink-0 mt-0.5 ${held ? 'text-muted-foreground' : 'text-destructive'}`} aria-hidden="true" />
          <div className="flex flex-col gap-1 min-w-0">
            <h2 className="font-semibold leading-snug break-words">{recipe.filename}</h2>
            <p className="text-sm text-muted-foreground">
              {reported ? 'Reported' : held ? 'On hold' : 'Flagged'} · {uploadKind(recipe)} · {uploader ?? 'Unknown uploader'}
              {when && <> · {when}</>}
            </p>
            {reported && (
              <p className="text-sm">
                {reportReasonCounts(reports).map(r => `${r.label} ×${r.count}`).join(', ') || 'Reported'}
              </p>
            )}
            {recipe.source_url && !recipe.storage_path && (
              // Shown as text, not a link: the page may be what was flagged.
              <p className="text-xs text-muted-foreground break-all">{recipe.source_url}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canOpen && (
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => onOpen(recipe)}>
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              Open
            </Button>
          )}
          <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => onDecide(recipe, reported ? 'keep' : 'approve')}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
            {reported ? 'Keep' : 'Approve'}
          </Button>
          {!held && (
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => onDecide(recipe, 'hold')}>
              <CirclePause className="h-3.5 w-3.5 mr-1" />
              Hold
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => onDecide(recipe, 'remove')}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" />
            Remove
          </Button>
          {canSuspend && (
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => onDecide(recipe, 'remove', true)}
            >
              <UserX className="h-3.5 w-3.5 mr-1" />
              Remove and suspend
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function ReviewList({ onSuspended }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [reports, setReports] = useState({}) // recipe id → its open reports
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('recipes')
      .select('id, filename, status, uploaded_by, storage_path, page_photos, cover_path, page_images, source_url, processing_completed_at, reported_at')
      .in('status', ['flagged', 'held'])
    if (error) {
      toast.error(`Could not load the review list: ${error.message}`)
      setLoading(false)
      return
    }
    setRows(data ?? [])
    const reportedIds = (data ?? []).filter(r => r.reported_at).map(r => r.id)
    if (reportedIds.length > 0) {
      const { data: reps } = await supabase.from('recipe_reports').select('recipe_id, reason').in('recipe_id', reportedIds).is('resolved_at', null)
      const byRecipe = {}
      for (const rep of reps ?? []) (byRecipe[rep.recipe_id] ??= []).push(rep)
      setReports(byRecipe)
    }
    const ids = [...new Set((data ?? []).map(r => r.uploaded_by).filter(Boolean))]
    if (ids.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      setNames(Object.fromEntries((profiles ?? []).map(p => [p.id, p.display_name])))
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const queue = useMemo(() => reviewQueue(rows), [rows])

  // Opens the PDF, or each cookbook page photo, in a new tab.
  async function handleOpen(recipe) {
    // A PDF, or cookbook photos, or (a link import whose images were flagged) its cover and page photos.
    const paths = recipe.storage_path ? [recipe.storage_path]
      : recipe.page_photos?.length ? recipe.page_photos
        : [recipe.cover_path, ...(recipe.page_images ?? [])].filter(Boolean)
    // Opened before the await, so the browser doesn't block them as pop-ups.
    const tabs = paths.map(() => window.open('about:blank', '_blank'))
    const { data, error } = await supabase.storage.from('recipe-pdfs').createSignedUrls(paths, 60)
    tabs.forEach((tab, i) => {
      if (!tab) return
      const url = data?.[i]?.signedUrl
      if (error || !url) { tab.close(); return }
      tab.opener = null
      tab.location.href = url
    })
    if (error) toast.error(`Could not open the upload: ${error.message}`)
  }

  async function handleDecide(recipe, decision, suspend = false) {
    const reported = Boolean(recipe.reported_at)
    if (!window.confirm(suspend ? SUSPEND_CONFIRM : (reported ? REPORT_CONFIRM : CONFIRM)[decision])) return
    let note = null
    if (decision !== 'approve' && decision !== 'keep') {
      const typed = window.prompt('Note for the audit log (optional, for example "reported to Offlimits"):', '')
      if (typed === null) return
      note = cleanReviewNote(typed) || null
    }
    setBusy(recipe.id)
    const toastId = toast.loading('Saving decision…')
    try {
      const { data: files, error } = reported
        ? await supabase.rpc('review_report', { p_recipe: recipe.id, p_decision: decision, p_note: note })
        : await supabase.rpc('review_recipe', { p_recipe: recipe.id, p_decision: decision, p_note: note })
      if (error) throw error
      if (decision === 'remove' && files?.length > 0) {
        // Any file left behind here is deleted by the 48-hour cleanup, with the row.
        const { error: storageError } = await supabase.storage.from('recipe-pdfs').remove(files)
        if (storageError) console.warn('flagged files not all deleted yet', storageError.message)
      }
      setRows(prev => prev.map(r => (r.id === recipe.id ? { ...r, status: STATUS_AFTER[decision] } : r)))
      const doneText = (reported ? REPORT_DONE : DONE)[decision]
      if (suspend) {
        const result = await suspendAfterRemove(recipe.uploaded_by, note, doneText)
        if (result.ok) toast.success(result.text, { id: toastId })
        else toast.error(result.text, { id: toastId })
        onSuspended()
      } else {
        toast.success(doneText, { id: toastId })
      }
    } catch (err) {
      toast.error(`Could not save the decision: ${err.message ?? 'unknown error'}`, { id: toastId })
      // Another admin may have decided first: show the list as it is now.
      load()
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  }
  if (queue.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing to review. Flagged uploads show up here.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      {queue.map(recipe => (
        <ReviewItem
          key={recipe.id}
          recipe={recipe}
          uploader={names[recipe.uploaded_by]}
          reports={reports[recipe.id]}
          busy={busy === recipe.id}
          canSuspend={canOfferSuspend('recipe', recipe, me)}
          onOpen={handleOpen}
          onDecide={handleDecide}
        />
      ))}
    </div>
  )
}

const PHOTO_CONFIRM = {
  approve: 'Approve this photo? It becomes visible to the people the owner shared it with.',
  remove: 'Remove this photo? Its files are deleted now and the owner is told it broke the terms of use.',
}
const PHOTO_DONE = { approve: 'Photo approved.', remove: 'Photo removed.' }
// The two kinds of photo that wait here: food map photos and photos of cooked dishes (ADR 0022).
const PHOTO_SOURCES = {
  food: { table: 'food_photos', bucket: 'food-photos', reportColumn: 'photo_id', reviewRpc: 'review_food_photo', empty: 'No held photos.', alt: 'Held food photo' },
  cook: { table: 'recipe_cook_photos', bucket: 'cook-photos', reportColumn: 'cook_photo_id', reviewRpc: 'review_cook_photo', empty: 'No held cook photos.', alt: 'Held photo of a cooked dish' },
}

// Food photos Gemini flagged (ADR 0017 step e). A held photo is kept untouched until an admin
// decides: Approve shows it, Remove deletes its files. The owner sees "Under review" meanwhile.
function PhotoReviewList({ onSuspended, kind = 'food' }) {
  const src = PHOTO_SOURCES[kind]
  const { session } = useAuth()
  const me = session?.user?.id
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [urls, setUrls] = useState({})
  const [reports, setReports] = useState({}) // photo id -> its open reports
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from(src.table)
      .select('id, owner_id, photo_path, thumb_path, created_at, check_status, reported_at')
      .eq('check_status', 'held')
    if (error) {
      toast.error(`Could not load the held photos: ${error.message}`)
      setLoading(false)
      return
    }
    const held = photoReviewQueue(data)
    setRows(held)
    if (held.length > 0) {
      const { data: signed } = await supabase.storage.from(src.bucket).createSignedUrls(held.map(r => r.thumb_path), 600)
      setUrls(Object.fromEntries((signed ?? []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])))
      const ids = [...new Set(held.map(r => r.owner_id))]
      const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      setNames(Object.fromEntries((profiles ?? []).map(pr => [pr.id, pr.display_name])))
      const reportedIds = held.filter(r => r.reported_at).map(r => r.id)
      if (reportedIds.length > 0) {
        const { data: reps } = await supabase.from('content_reports').select(`${src.reportColumn}, reason`).in(src.reportColumn, reportedIds).is('resolved_at', null)
        const byPhoto = {}
        for (const r of reps ?? []) (byPhoto[r[src.reportColumn]] ??= []).push(r)
        setReports(byPhoto)
      } else setReports({})
    }
    setLoading(false)
  }, [src])

  useEffect(() => { load() }, [load])

  async function open(photo) {
    // Opened before the await, so the browser doesn't block it as a pop-up.
    const tab = window.open('about:blank', '_blank')
    const { data, error } = await supabase.storage.from(src.bucket).createSignedUrl(photo.photo_path, 60)
    if (!tab) return
    if (error || !data?.signedUrl) { tab.close(); toast.error('Could not open the photo.'); return }
    tab.opener = null
    tab.location.href = data.signedUrl
  }

  async function decide(photo, decision, suspend = false) {
    if (!window.confirm(suspend ? SUSPEND_CONFIRM : PHOTO_CONFIRM[decision])) return
    let note = null
    if (decision === 'remove') {
      const typed = window.prompt('Note for the audit log (optional, for example "reported to Offlimits"):', '')
      if (typed === null) return
      note = cleanReviewNote(typed) || null
    }
    setBusy(photo.id)
    const toastId = toast.loading('Saving decision…')
    try {
      const { data: files, error } = await supabase.rpc(src.reviewRpc, { p_photo: photo.id, p_decision: decision, p_note: note })
      if (error) throw error
      if (decision === 'remove' && files?.length > 0) {
        const { error: storageError } = await supabase.storage.from(src.bucket).remove(files)
        if (storageError) console.warn('removed photo files not all deleted', storageError.message)
      }
      setRows(prev => prev.filter(r => r.id !== photo.id))
      if (suspend) {
        const result = await suspendAfterRemove(photo.owner_id, note, PHOTO_DONE[decision])
        if (result.ok) toast.success(result.text, { id: toastId })
        else toast.error(result.text, { id: toastId })
        onSuspended()
      } else {
        toast.success(PHOTO_DONE[decision], { id: toastId })
      }
    } catch (err) {
      toast.error(`Could not save the decision: ${err.message ?? 'unknown error'}`, { id: toastId })
      // Another admin may have decided first: show the list as it is now.
      load()
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{src.empty}</p>
  return (
    <div className="flex flex-col gap-4">
      {rows.map(photo => (
        <Card key={photo.id}>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {urls[photo.thumb_path]
                ? <img src={urls[photo.thumb_path]} alt={src.alt} className="h-28 w-28 shrink-0 rounded-lg object-cover" />
                : <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-destructive" aria-hidden="true" />}
              <p className="text-sm text-muted-foreground">
                {photo.reported_at ? 'Reported' : 'Flagged'} · {names[photo.owner_id] ?? 'Unknown uploader'} · {dateFormat.format(new Date(photo.created_at))}
                {photo.reported_at && (
                  <span className="block">{reportReasonCounts(reports[photo.id]).map(r => `${r.label} ×${r.count}`).join(', ') || 'Reported'}</span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="rounded-full" disabled={busy === photo.id} onClick={() => open(photo)}>
                <ExternalLink className="h-3.5 w-3.5 mr-1" />
                Open
              </Button>
              <Button variant="outline" size="sm" className="rounded-full" disabled={busy === photo.id} onClick={() => decide(photo, 'approve')}>
                {busy === photo.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                Approve
              </Button>
              <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === photo.id} onClick={() => decide(photo, 'remove')}>
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Remove
              </Button>
              {canOfferSuspend('photo', photo, me) && (
                <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === photo.id} onClick={() => decide(photo, 'remove', true)}>
                  <UserX className="h-3.5 w-3.5 mr-1" />
                  Remove and suspend
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

const COMMENT_CONFIRM = {
  keep: 'Keep this comment? It becomes visible to everyone again.',
  remove: 'Remove this comment? It is deleted now.',
}
const COMMENT_DONE = { keep: 'Comment kept.', remove: 'Comment removed.' }

// Public comments someone reported (ADR 0017 rule 6, step f part 2). A reported comment is hidden
// from everyone but its author and admins until an admin decides: Keep shows it, Remove deletes it.
function CommentReportList({ onSuspended }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [reports, setReports] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('recipe_comments')
      .select('id, author, body, created_at, hidden_at, recipe_id')
      .not('hidden_at', 'is', null)
      .order('hidden_at')
    if (error) {
      toast.error(`Could not load the reported comments: ${error.message}`)
      setLoading(false)
      return
    }
    const list = data ?? []
    setRows(list)
    if (list.length > 0) {
      const ids = [...new Set(list.map(r => r.author))]
      const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      setNames(Object.fromEntries((profiles ?? []).map(pr => [pr.id, pr.display_name])))
      const { data: reps } = await supabase.from('content_reports').select('comment_id, reason').in('comment_id', list.map(r => r.id)).is('resolved_at', null)
      const byComment = {}
      for (const r of reps ?? []) (byComment[r.comment_id] ??= []).push(r)
      setReports(byComment)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function decide(comment, decision, suspend = false) {
    if (!window.confirm(suspend ? SUSPEND_CONFIRM : COMMENT_CONFIRM[decision])) return
    let note = null
    if (decision === 'remove') {
      const typed = window.prompt('Note for the audit log (optional):', '')
      if (typed === null) return
      note = cleanReviewNote(typed) || null
    }
    setBusy(comment.id)
    const toastId = toast.loading('Saving decision…')
    try {
      const { error } = await supabase.rpc('review_comment_report', { p_comment: comment.id, p_decision: decision, p_note: note })
      if (error) throw error
      setRows(prev => prev.filter(r => r.id !== comment.id))
      if (suspend) {
        const result = await suspendAfterRemove(comment.author, note, COMMENT_DONE[decision])
        if (result.ok) toast.success(result.text, { id: toastId })
        else toast.error(result.text, { id: toastId })
        onSuspended()
      } else {
        toast.success(COMMENT_DONE[decision], { id: toastId })
      }
    } catch (err) {
      toast.error(`Could not save the decision: ${err.message ?? 'unknown error'}`, { id: toastId })
      load()
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No reported comments.</p>
  return (
    <div className="flex flex-col gap-4">
      {rows.map(c => (
        <Card key={c.id}>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Reported · {names[c.author] ?? 'Unknown author'} · {dateFormat.format(new Date(c.created_at))}
              <span className="block">{reportReasonCounts(reports[c.id]).map(r => `${r.label} ×${r.count}`).join(', ') || 'Reported'}</span>
            </p>
            <p className="whitespace-pre-line text-[15px]">{c.body}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="rounded-full" disabled={busy === c.id} onClick={() => decide(c, 'keep')}>
                {busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                Keep
              </Button>
              <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === c.id} onClick={() => decide(c, 'remove')}>
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Remove
              </Button>
              {canOfferSuspend('comment', c, me) && (
                <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === c.id} onClick={() => decide(c, 'remove', true)}>
                  <UserX className="h-3.5 w-3.5 mr-1" />
                  Remove and suspend
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// Comments on food photos someone reported (ADR 0035). Same rules as recipe comments: hidden from everyone
// but the author and admins until an admin decides; Keep shows it, Remove deletes it.
function PhotoCommentReportList({ onSuspended }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [reports, setReports] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('food_photo_comments')
      .select('id, author, body, created_at, hidden_at, photo_id')
      .not('hidden_at', 'is', null)
      .order('hidden_at')
    if (error) {
      toast.error(`Could not load the reported comments: ${error.message}`)
      setLoading(false)
      return
    }
    const list = data ?? []
    setRows(list)
    if (list.length > 0) {
      const ids = [...new Set(list.map(r => r.author))]
      const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', ids)
      setNames(Object.fromEntries((profiles ?? []).map(pr => [pr.id, pr.display_name])))
      const { data: reps } = await supabase.from('content_reports').select('photo_comment_id, reason').in('photo_comment_id', list.map(r => r.id)).is('resolved_at', null)
      const byComment = {}
      for (const r of reps ?? []) (byComment[r.photo_comment_id] ??= []).push(r)
      setReports(byComment)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function decide(comment, decision, suspend = false) {
    if (!window.confirm(suspend ? SUSPEND_CONFIRM : COMMENT_CONFIRM[decision])) return
    let note = null
    if (decision === 'remove') {
      const typed = window.prompt('Note for the audit log (optional):', '')
      if (typed === null) return
      note = cleanReviewNote(typed) || null
    }
    setBusy(comment.id)
    const toastId = toast.loading('Saving decision…')
    try {
      const { error } = await supabase.rpc('review_photo_comment_report', { p_comment: comment.id, p_decision: decision, p_note: note })
      if (error) throw error
      setRows(prev => prev.filter(r => r.id !== comment.id))
      if (suspend) {
        const result = await suspendAfterRemove(comment.author, note, COMMENT_DONE[decision])
        if (result.ok) toast.success(result.text, { id: toastId })
        else toast.error(result.text, { id: toastId })
        onSuspended()
      } else {
        toast.success(COMMENT_DONE[decision], { id: toastId })
      }
    } catch (err) {
      toast.error(`Could not save the decision: ${err.message ?? 'unknown error'}`, { id: toastId })
      load()
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No reported photo comments.</p>
  return (
    <div className="flex flex-col gap-4">
      {rows.map(c => (
        <Card key={c.id}>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Reported · {names[c.author] ?? 'Unknown author'} · {dateFormat.format(new Date(c.created_at))}
              <span className="block">{reportReasonCounts(reports[c.id]).map(r => `${r.label} ×${r.count}`).join(', ') || 'Reported'}</span>
            </p>
            <p className="whitespace-pre-line text-[15px]">{c.body}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="rounded-full" disabled={busy === c.id} onClick={() => decide(c, 'keep')}>
                {busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                Keep
              </Button>
              <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === c.id} onClick={() => decide(c, 'remove')}>
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Remove
              </Button>
              {canOfferSuspend('comment', c, me) && (
                <Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" disabled={busy === c.id} onClick={() => decide(c, 'remove', true)}>
                  <UserX className="h-3.5 w-3.5 mr-1" />
                  Remove and suspend
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// People an admin suspended (ADR 0017 step f part 3b). Lift lets them sign in again and shows their content again.
function SuspendedList({ refreshKey }) {
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('suspensions').select('user_id, suspended_at, note').order('suspended_at', { ascending: false })
    if (error) {
      toast.error(`Could not load the suspended people: ${error.message}`)
      setLoading(false)
      return
    }
    const list = data ?? []
    setRows(list)
    if (list.length > 0) {
      const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', list.map(r => r.user_id))
      setNames(Object.fromEntries((profiles ?? []).map(pr => [pr.id, pr.display_name])))
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load, refreshKey])

  async function lift(row) {
    if (!window.confirm('Lift this suspension? They can sign in again and what they added is visible again.')) return
    setBusy(row.user_id)
    const problem = await suspendUser(row.user_id, 'lift')
    if (problem) toast.error(problem)
    else toast.success('Suspension lifted.')
    setBusy(null)
    load()
  }

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nobody is suspended.</p>
  return (
    <div className="flex flex-col gap-4">
      {rows.map(row => (
        <Card key={row.user_id}>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {names[row.user_id] ?? 'Unknown person'} · {dateFormat.format(new Date(row.suspended_at))}
              {row.note && <span className="block">{row.note}</span>}
            </p>
            <div>
              <Button variant="outline" size="sm" className="rounded-full" disabled={busy === row.user_id} onClick={() => lift(row)}>
                {busy === row.user_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                Lift suspension
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// Sets the course of recipes that have none (ADR 0018), 25 at a time, until none are left or a round
// changes nothing (Gemini could not place the rest). Admins only; the function checks it too.
function CourseBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { count: n } = await supabase.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('course', null)
    setMissing(n ?? 0)
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Setting courses…')
    const result = await backfillCourses(({ remaining }) => toast.loading(`Setting courses… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else toast.success(result.remaining > 0 ? `Done for now: ${result.remaining} recipes could not be placed.` : 'All recipes have a course.', { id: toastId })
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every recipe has a course.' : `${missing} recipe${missing === 1 ? ' has' : 's have'} no course.`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Set courses with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Puts older recipes' ingredients in order of use and adds prep notes (ADR 0019), 10 recipes at a time,
// until none are left or a round changes nothing. Admins only; the function checks it too.
function IngredientOrderBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { count: n } = await supabase.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('ingredients_ordered_at', null)
    setMissing(n ?? 0)
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Sorting ingredients…')
    const result = await backfillIngredientOrder(({ remaining }) => toast.loading(`Sorting ingredients… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else toast.success(result.remaining > 0 ? `Done for now: ${result.remaining} recipes could not be sorted.` : 'All recipes are sorted.', { id: toastId })
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every recipe lists its ingredients in order of use.' : `${missing} recipe${missing === 1 ? ' is' : 's are'} not sorted yet (ingredients in order of use, with prep notes).`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Sort ingredients with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Estimates weights for older recipes' ingredients (ADR 0026), 20 recipes at a time, until none are left or
// a round changes nothing. Admins only; the function checks it too.
function IngredientWeightsBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { count: n } = await supabase.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('weights_estimated_at', null)
    setMissing(n ?? 0)
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Estimating weights…')
    const result = await backfillIngredientWeights(({ remaining }) => toast.loading(`Estimating weights… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else toast.success(result.remaining > 0 ? `Done for now: ${result.remaining} recipes could not be done.` : 'All recipes have weights.', { id: toastId })
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every recipe has estimated weights.' : `${missing} recipe${missing === 1 ? ' has' : 's have'} no estimated weights yet.`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Estimate weights with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Tells vegan from vegetarian for older vegetarian recipes (ADR 0027), 25 recipes at a time, until none are
// left or a round changes nothing. Admins only; the function checks it too.
function RecipeDietBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { count: n, error } = await supabase.from('recipes').select('id', { count: 'exact', head: true })
      .eq('status', 'ready').eq('protein_source', 'Vegetarian').is('diet', null)
    setMissing(error ? 'error' : (n ?? 0))
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Checking vegetarian recipes…')
    const result = await backfillRecipeDiet(({ remaining }) => toast.loading(`Checking vegetarian recipes… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else toast.success(result.remaining > 0 ? `Done for now: ${result.remaining} recipes could not be checked.` : 'All vegetarian recipes are checked.', { id: toastId })
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (missing === 'error') return <p className="text-sm text-muted-foreground">Couldn&apos;t load the count. Try reloading the page.</p>
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every vegetarian recipe is marked vegetarian or vegan.' : `${missing} vegetarian recipe${missing === 1 ? ' is' : 's are'} not yet marked vegetarian or vegan.`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Check with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Finds the original foreign-language name of older recipes, a few at a time, each recipe once. Admins only; the
// function checks it too.
function OriginalNameBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { count: n, error } = await supabase.from('recipes').select('id', { count: 'exact', head: true })
      .eq('status', 'ready').eq('is_copy', false).eq('from_video', false).is('original_name_checked_at', null)
    setMissing(error ? 'error' : (n ?? 0))
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Looking for original names…')
    const result = await backfillOriginalNames(({ remaining }) => toast.loading(`Looking for original names… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else {
      const done = `${result.found} original name${result.found === 1 ? '' : 's'} added, ${result.renamed} recipe${result.renamed === 1 ? '' : 's'} renamed to English.`
      toast.success(result.remaining > 0 ? `${done} ${result.remaining} could not be read for now.` : done, { id: toastId, duration: 15000 })
    }
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (missing === 'error') return <p className="text-sm text-muted-foreground">Couldn&apos;t load the count. Try reloading the page.</p>
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every recipe has been checked.' : `${missing} recipe${missing === 1 ? ' has' : 's have'} not been checked. Keep this page open while it runs.`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Find with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Adds how an original name in another script sounds (แกงป่า, kaeng pa), from the names alone. Admins only; the
// function checks it too.
function RomanizedNameBackfill() {
  const [missing, setMissing] = useState(null)
  const [running, setRunning] = useState(false)

  const count = useCallback(async () => {
    const { data, error } = await supabase.from('recipes').select('original_name')
      .eq('status', 'ready').not('original_name', 'is', null).is('original_name_romanized', null).limit(1000)
    setMissing(error ? 'error' : data.filter(r => needsRomanized(r.original_name)).length)
  }, [])
  useEffect(() => { count() }, [count])

  async function run() {
    setRunning(true)
    const toastId = toast.loading('Adding spellings…')
    const result = await backfillRomanizedNames(({ remaining }) => toast.loading(`Adding spellings… ${remaining} left`, { id: toastId }))
    setRunning(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else toast.success(result.remaining > 0 ? `Done for now: ${result.remaining} names have no spelling yet.` : 'Every name has a spelling.', { id: toastId })
    count()
  }

  if (missing === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (missing === 'error') return <p className="text-sm text-muted-foreground">Couldn&apos;t load the count. Try reloading the page.</p>
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
          {missing === 0 ? 'Every name has a spelling.' : `${missing} name${missing === 1 ? ' has' : 's have'} no spelling in our letters yet.`}
        </p>
        {missing > 0 && (
          <Button variant="outline" size="sm" className="rounded-full" disabled={running} onClick={run}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Add with Gemini
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

// Looks up the history of the dish behind older recipes (docs/adr/0039), and lists the ones found so an admin can read
// them and take out a wrong one. Admins only; the function checks it too.
function DishHistoryBackfill() {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [missing, found] = await Promise.all([
      supabase.from('recipes').select('id', { count: 'exact', head: true }).eq('status', 'ready').is('dish_history_checked_at', null),
      supabase.from('recipes').select('name, dish_history').eq('status', 'ready').not('dish_history', 'is', null).order('name').limit(1000),
    ])
    if (missing.error || found.error) { setState('error'); return }
    // Recipes with the same dish share one history; a country's version can have its own.
    const byText = new Map()
    for (const { name, dish_history: history } of found.data) {
      const key = `${history.title}|${history.text}`
      const entry = byText.get(key) ?? { ...history, key, recipes: [] }
      entry.recipes.push(name)
      byText.set(key, entry)
    }
    setState({
      missing: missing.count ?? 0,
      histories: [...byText.values()].sort((a, b) => a.title.localeCompare(b.title)),
      recipes: found.data.length,
    })
  }, [])
  useEffect(() => { load() }, [load])

  async function run() {
    setBusy(true)
    const toastId = toast.loading('Looking up dish histories…')
    const result = await backfillDishHistory(({ remaining }) => toast.loading(`Looking up dish histories… ${remaining} left`, { id: toastId }))
    setBusy(false)
    if (result.error) toast.error(result.error, { id: toastId })
    else if (result.remaining > 0) toast.success(`Done for now: ${result.found} found, ${result.remaining} still to do. Try those again later.`, { id: toastId })
    else toast.success(`Done: ${result.found} recipes got a history.`, { id: toastId })
    load()
  }

  async function remove(history) {
    const count = history.recipes.length
    if (!window.confirm(`Remove the history of ${history.dish} from ${count} recipe${count === 1 ? '' : 's'}?`)) return
    setBusy(true)
    const error = await removeDishHistory(history)
    setBusy(false)
    if (error) toast.error(error)
    else toast.success('History removed.')
    load()
  }

  if (state === null) return <Loader2 className="h-6 w-6 animate-spin text-primary-text" aria-label="Loading" />
  if (state === 'error') return <p className="text-sm text-muted-foreground">Couldn&apos;t load the count. Try reloading the page.</p>
  const { missing, histories, recipes } = state
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground flex-1 min-w-[12rem]">
            {missing === 0 ? 'Every recipe has been looked up.' : `${missing} recipe${missing === 1 ? ' has' : 's have'} not been looked up yet.`}
          </p>
          {missing > 0 && (
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={run}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              Look up histories
            </Button>
          )}
        </div>
        {histories.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold">
              Read the histories ({histories.length} dish{histories.length === 1 ? '' : 'es'}, {recipes} recipe{recipes === 1 ? '' : 's'})
            </summary>
            <ul className="mt-3 flex flex-col gap-4">
              {histories.map(h => (
                <li key={h.key} className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
                  <p className="font-semibold">About {h.dish}</p>
                  <p>{h.text}</p>
                  <p className="text-muted-foreground">On: {h.recipes.join(', ')}</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a href={h.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary-text underline">
                      Wikipedia: {h.title} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => remove(h)}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

export default function Review() {
  const { isAdmin } = useAuth()
  const [suspendedKey, setSuspendedKey] = useState(0)
  const refreshSuspended = useCallback(() => setSuspendedKey(k => k + 1), [])
  // The admin flag is loaded before the signed-in pages render, so this doesn't bounce an admin.
  if (!isAdmin) return <Navigate to="/recipes" replace />
  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <Button variant="outline" asChild>
          <Link to="/recipes"><ArrowLeft className="h-4 w-4" /> Back to recipes</Link>
        </Button>
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Review uploads</h1>
        <p className="text-sm text-muted-foreground">
          Uploads Gemini flagged as unsafe, and those on hold. Only admins can see them. Approve reads the upload again
          without the content checks; Remove deletes its files; Hold keeps it here.
        </p>
      </div>
      <ReviewList onSuspended={refreshSuspended} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Food photos</h2>
        <p className="text-sm text-muted-foreground">
          Photos Gemini flagged or people reported. They are kept as they are, and only their owner and admins can see them, until you decide.
          Approve shows the photo; Remove deletes its files.
        </p>
      </div>
      <PhotoReviewList onSuspended={refreshSuspended} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Photos of cooked dishes</h2>
        <p className="text-sm text-muted-foreground">
          Photos people added with &ldquo;I cooked this&rdquo; that Gemini flagged or people reported. Same rules as food photos:
          Approve shows the photo; Remove deletes its files.
        </p>
      </div>
      <PhotoReviewList kind="cook" onSuspended={refreshSuspended} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Reported comments</h2>
        <p className="text-sm text-muted-foreground">
          Public comments people reported. Only the author and admins see them until you decide.
          Keep shows the comment again; Remove deletes it.
        </p>
      </div>
      <CommentReportList onSuspended={refreshSuspended} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Reported photo comments</h2>
        <p className="text-sm text-muted-foreground">
          Comments on food photos people reported. Only the author and admins see them until you decide.
          Keep shows the comment again; Remove deletes it.
        </p>
      </div>
      <PhotoCommentReportList onSuspended={refreshSuspended} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Suspended people</h2>
        <p className="text-sm text-muted-foreground">
          Suspended people cannot sign in, and what they added is hidden from everyone but admins. A session that was already open
          can last up to an hour. Lift a suspension to undo all of it. Suspend someone with Remove and suspend, above.
        </p>
      </div>
      <SuspendedList refreshKey={suspendedKey} />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Recipe courses</h2>
        <p className="text-sm text-muted-foreground">
          New recipes get a course (mains, desserts, soups…) when they are read. Recipes added earlier have none until you set them here.
          Gemini sees only each recipe&apos;s name and first ingredients.
        </p>
      </div>
      <CourseBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Ingredient order</h2>
        <p className="text-sm text-muted-foreground">
          New recipes list ingredients in the order the steps use them, with prep notes (diced, grated…). Recipes added earlier can be sorted here.
          Gemini sees each recipe&apos;s ingredients and steps; your edits and existing notes are kept.
        </p>
      </div>
      <IngredientOrderBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Ingredient weights</h2>
        <p className="text-sm text-muted-foreground">
          New recipes get an estimated weight in grams for each ingredient when they are read. Recipes added earlier can be done here.
          Gemini sees only each recipe&apos;s ingredient list; the recipe&apos;s own amounts are never changed.
        </p>
      </div>
      <IngredientWeightsBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Vegan or vegetarian</h2>
        <p className="text-sm text-muted-foreground">
          Vegan swaps need to know which vegetarian recipes are already vegan. New recipes are marked when they are read; recipes added earlier can be checked here.
          Gemini sees only each recipe&apos;s name and ingredient names.
        </p>
      </div>
      <RecipeDietBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Original names</h2>
        <p className="text-sm text-muted-foreground">
          A recipe from a source in another language shows its original name under the English one. Recipes added earlier can be checked here.
          Gemini reads each recipe&apos;s PDF, page or photos once. A foreign recipe name becomes the English one, unless someone edited the recipe.
          Recipes from videos can&apos;t be checked.
        </p>
      </div>
      <OriginalNameBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">How original names sound</h2>
        <p className="text-sm text-muted-foreground">
          An original name in another script (Thai, Korean, Chinese…) also shows how it sounds in our letters. Recipes added earlier can be done here.
          Gemini sees only the recipe names.
        </p>
      </div>
      <RomanizedNameBackfill />
      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">Dish histories</h2>
        <p className="text-sm text-muted-foreground">
          A short history of the dish behind a recipe, from Wikipedia. New recipes are looked up when they are read; recipes added earlier can be done here.
          Gemini sees only each recipe&apos;s name, original name and cuisine, and the Wikipedia article. Recipes that are not a known dish get none.
        </p>
      </div>
      <DishHistoryBackfill />
    </div>
  )
}
