import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Check, CirclePause, ExternalLink, Loader2, ShieldAlert, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { reviewQueue, uploadKind } from '@/lib/uploadReview'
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
const STATUS_AFTER = { approve: 'pending', remove: 'rejected', hold: 'held' }

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function ReviewItem({ recipe, uploader, busy, onOpen, onDecide }) {
  const held = recipe.status === 'held'
  const canOpen = recipe.storage_path || recipe.page_photos?.length > 0
  const when = recipe.processing_completed_at ? dateFormat.format(new Date(recipe.processing_completed_at)) : null
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <ShieldAlert className={`h-5 w-5 shrink-0 mt-0.5 ${held ? 'text-muted-foreground' : 'text-destructive'}`} aria-hidden="true" />
          <div className="flex flex-col gap-1 min-w-0">
            <h2 className="font-semibold leading-snug break-words">{recipe.filename}</h2>
            <p className="text-sm text-muted-foreground">
              {held ? 'On hold' : 'Flagged'} · {uploadKind(recipe)} · {uploader ?? 'Unknown uploader'}
              {when && <> · {when}</>}
            </p>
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
          <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => onDecide(recipe, 'approve')}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
            Approve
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
        </div>
      </CardContent>
    </Card>
  )
}

function ReviewList() {
  const [rows, setRows] = useState([])
  const [names, setNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('recipes')
      .select('id, filename, status, uploaded_by, storage_path, page_photos, source_url, processing_completed_at')
      .in('status', ['flagged', 'held'])
    if (error) {
      toast.error(`Could not load the review list: ${error.message}`)
      setLoading(false)
      return
    }
    setRows(data ?? [])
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
    const paths = recipe.storage_path ? [recipe.storage_path] : (recipe.page_photos ?? [])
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

  async function handleDecide(recipe, decision) {
    if (!window.confirm(CONFIRM[decision])) return
    let note = null
    if (decision !== 'approve') {
      const typed = window.prompt('Note for the audit log (optional, for example "reported to Offlimits"):', '')
      if (typed === null) return
      note = cleanReviewNote(typed) || null
    }
    setBusy(recipe.id)
    const toastId = toast.loading('Saving decision…')
    try {
      const { data: files, error } = await supabase.rpc('review_recipe', { p_recipe: recipe.id, p_decision: decision, p_note: note })
      if (error) throw error
      if (decision === 'remove' && files?.length > 0) {
        // Any file left behind here is deleted by the 48-hour cleanup, with the row.
        const { error: storageError } = await supabase.storage.from('recipe-pdfs').remove(files)
        if (storageError) console.warn('flagged files not all deleted yet', storageError.message)
      }
      setRows(prev => prev.map(r => (r.id === recipe.id ? { ...r, status: STATUS_AFTER[decision] } : r)))
      toast.success(DONE[decision], { id: toastId })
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
          busy={busy === recipe.id}
          onOpen={handleOpen}
          onDecide={handleDecide}
        />
      ))}
    </div>
  )
}

export default function Review() {
  const { isAdmin } = useAuth()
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
      <ReviewList />
    </div>
  )
}
