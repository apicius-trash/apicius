import { useEffect, useState } from 'react'
import { BookOpen, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { checkCookbookSourceEdit, cookbookSourceLabel } from '../../supabase/functions/_shared/cookbook.ts'

// Cookbook recipes (docs/adr/0013, C3): "From: <book>, p. <page>" under the recipe tabs, and
// the page photos as their own tab. The uploader can correct the book and page
// (set_cookbook_source checks it is their recipe).

const ERRORS = {
  invalid_title: 'Keep the book title under 120 characters.',
  invalid_page: 'Use a page number, like 189 or 42–43.',
  not_found: 'Only the person who added this recipe can change this.',
  not_signed_in: 'Sign in again, then try once more.',
}

export function CookbookSourceLine({ recipe }) {
  const { session } = useAuth()
  const mine = session?.user?.id && session.user.id === recipe.uploaded_by
  const [source, setSource] = useState({ title: recipe.cookbook_title ?? null, page: recipe.cookbook_page ?? null })
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [page, setPage] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setSource({ title: recipe.cookbook_title ?? null, page: recipe.cookbook_page ?? null })
    setEditing(false)
  }, [recipe.id, recipe.cookbook_title, recipe.cookbook_page])

  const label = cookbookSourceLabel(source.title, source.page)
  if (!label && !mine) return null

  function open() {
    setTitle(source.title ?? ''); setPage(source.page ?? ''); setMessage(null); setEditing(true)
  }
  async function save(e) {
    e.preventDefault()
    const check = checkCookbookSourceEdit(title, page)
    if (!check.ok) { setMessage(check.message); return }
    setBusy(true)
    const { error } = await supabase.rpc('set_cookbook_source', { p_recipe: recipe.id, p_title: check.title ?? '', p_page: check.page ?? '' })
    setBusy(false)
    if (error) {
      const code = Object.keys(ERRORS).find(c => error.message.includes(c))
      setMessage(code ? ERRORS[code] : 'Something went wrong. Try again.')
      return
    }
    setSource({ title: check.title, page: check.page })
    setEditing(false)
    toast.success('Saved.')
  }

  if (editing) {
    return (
      <form onSubmit={save} className="-mt-2 flex flex-col gap-2 self-stretch rounded-[14px] border border-input p-3 sm:max-w-[520px]">
        <label className="text-[13px] font-semibold" htmlFor="cookbook-title-input">Cookbook</label>
        <input id="cookbook-title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Book title" maxLength={140}
          className="h-10 rounded-xl border border-input bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
        <label className="text-[13px] font-semibold" htmlFor="cookbook-page-input">Page</label>
        <input id="cookbook-page-input" value={page} onChange={(e) => setPage(e.target.value)} placeholder="e.g. 189" maxLength={12}
          className="h-10 w-32 rounded-xl border border-input bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
        {message && <p className="text-sm text-destructive">{message}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="h-9 rounded-full px-4 text-sm">Cancel</button>
        </div>
      </form>
    )
  }
  return (
    <p className="-mt-2 inline-flex flex-wrap items-center gap-1.5 self-start text-sm font-semibold">
      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label ?? 'From a cookbook'}</span>
      {mine && (
        <button type="button" onClick={open} className="inline-flex items-center gap-1 text-[13px] text-primary-text underline underline-offset-2">
          <Pencil className="h-3 w-3" aria-hidden="true" /> {label ? 'Edit' : 'Add book and page'}
        </button>
      )}
    </p>
  )
}

// The page photos, in order, full width; each opens full size in a new tab.
export function CookbookPagesView({ paths }) {
  const [urls, setUrls] = useState(null)
  const key = (paths ?? []).join('|')
  useEffect(() => {
    let cancelled = false
    setUrls(null)
    if (!key) { setUrls([]); return undefined }
    supabase.storage.from('recipe-pdfs').createSignedUrls(key.split('|'), 3600).then(({ data }) => {
      if (!cancelled) setUrls((data ?? []).map(d => d.signedUrl ?? null))
    })
    return () => { cancelled = true }
  }, [key])
  if (urls === null) return <p className="text-sm text-muted-foreground">Loading pages…</p>
  return (
    <div className="flex flex-col gap-4">
      {urls.map((url, i) => url && (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open page ${i + 1} of ${urls.length} full size`}>
          <img src={url} alt={`Cookbook page ${i + 1}`} loading="lazy" className="w-full rounded-[18px] border border-border bg-card object-contain" />
        </a>
      ))}
    </div>
  )
}
