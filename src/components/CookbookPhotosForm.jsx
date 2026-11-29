import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, BookOpen, Crop, ImageOff, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { MAX_COOKBOOK_PHOTOS, cookbookPhotoPaths } from '../../supabase/functions/_shared/cookbook.ts'
import { cookbookFilename, cropOutputSize, defaultCrop, dragToCrop, moveItem } from '@/lib/cookbookUpload'
import { cropToJpeg, shrinkTo } from '@/lib/photoShrink'

// "Cookbook photos" (docs/adr/0013, C2): add a recipe from 1–4 photos of cookbook pages.
// Photos are put in reading order, shrunk to 2000 px with their metadata removed (no GPS),
// uploaded to pages/<you>/<recipe>/, and a recipe row is saved with page_photos; the webhook
// runs parse-recipe, which reads them with Gemini. The cover is a box the uploader drags on
// one photo (or none).

const PAGE_SIZE = 2000

// Drag a box on a photo to choose the cover.
function CoverCropper({ photo, initial, onDone, onCancel }) {
  const imgRef = useRef(null)
  const [natural, setNatural] = useState(null)
  const [crop, setCrop] = useState(initial ?? null)
  const [drag, setDrag] = useState(null) // { a, b } in CSS pixels
  const [broken, setBroken] = useState(false)

  function onLoad(e) {
    const n = { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }
    setNatural(n)
    if (!crop) setCrop(defaultCrop(n))
  }
  const point = (e) => {
    const r = imgRef.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const shown = () => ({ width: imgRef.current.clientWidth, height: imgRef.current.clientHeight })

  function down(e) { if (!natural) return; e.currentTarget.setPointerCapture(e.pointerId); const p = point(e); setDrag({ a: p, b: p }) }
  function move(e) { if (drag) setDrag({ ...drag, b: point(e) }) }
  function up() {
    if (!drag) return
    const next = dragToCrop(drag.a, drag.b, shown(), natural)
    if (next) setCrop(next)
    setDrag(null)
  }

  // The box to draw, as percentages of the photo.
  let box = null
  if (drag && natural) {
    const s = shown()
    const c = dragToCrop(drag.a, drag.b, s, natural)
    if (c) box = c
  } else box = crop
  const pct = box && natural
    ? { left: `${(box.x / natural.width) * 100}%`, top: `${(box.y / natural.height) * 100}%`, width: `${(box.width / natural.width) * 100}%`, height: `${(box.height / natural.height) * 100}%` }
    : null

  if (broken) {
    return (
      <div className="space-y-2 rounded-[14px] border border-input p-3 text-sm">
        <p>This browser can&apos;t show that photo, so it can&apos;t be cropped here. Choose another photo for the cover, or no cover.</p>
        <Button type="button" variant="outline" onClick={onCancel} className="h-9 rounded-full px-4">Back</Button>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <p className="text-sm">Drag a box around the dish.</p>
      <div className="relative mx-auto w-fit touch-none select-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        <img ref={imgRef} src={photo.url} alt="" onLoad={onLoad} onError={() => setBroken(true)} draggable={false} className="block max-h-[55vh] max-w-full rounded-lg" />
        {pct && <div className="pointer-events-none absolute rounded-sm border-[3px] border-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" style={pct} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!crop} onClick={() => onDone(crop)} className="h-9 rounded-full px-4 font-semibold">Use this box</Button>
        <Button type="button" variant="ghost" onClick={onCancel} className="h-9 rounded-full px-4">Cancel</Button>
      </div>
    </div>
  )
}

function Thumb({ url }) {
  const [broken, setBroken] = useState(false)
  return url && !broken
    ? <img src={url} alt="" onError={() => setBroken(true)} className="h-20 w-20 shrink-0 rounded-lg object-cover" />
    : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-muted"><ImageOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" /></span>
}

export default function CookbookPhotosForm({ onClose, onAdded }) {
  const { session } = useAuth()
  const inputRef = useRef(null)
  const [photos, setPhotos] = useState([]) // [{ id, file, url }]
  const [cover, setCover] = useState(null) // { photoId, crop }
  const [cropping, setCropping] = useState(null) // photo id
  const [busy, setBusy] = useState(null) // progress text
  const urls = useRef([])

  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  function addFiles(e) {
    const files = [...(e.target.files ?? [])].filter(f => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name))
    e.target.value = ''
    const room = MAX_COOKBOOK_PHOTOS - photos.length
    if (files.length > room) toast.error(`A recipe can have up to ${MAX_COOKBOOK_PHOTOS} photos.`)
    const added = files.slice(0, room).map(file => {
      const url = URL.createObjectURL(file)
      urls.current.push(url)
      return { id: crypto.randomUUID(), file, url }
    })
    setPhotos(p => [...p, ...added])
  }
  function remove(id) {
    setPhotos(p => p.filter(x => x.id !== id))
    if (cover?.photoId === id) setCover(null)
    if (cropping === id) setCropping(null)
  }

  async function submit() {
    const me = session.user.id
    const recipeId = crypto.randomUUID()
    const paths = cookbookPhotoPaths(me, recipeId, photos.length)
    const bucket = supabase.storage.from('recipe-pdfs')
    try {
      for (const [i, photo] of photos.entries()) {
        setBusy(`Preparing and uploading photo ${i + 1} of ${photos.length}…`)
        const blob = await shrinkTo(new Uint8Array(await photo.file.arrayBuffer()), PAGE_SIZE)
        const { error } = await bucket.upload(paths[i], blob, { contentType: 'image/jpeg', upsert: false })
        if (error) throw error
      }
      let coverPath = null
      const coverPhoto = cover && photos.find(p => p.id === cover.photoId)
      if (coverPhoto) {
        setBusy('Saving the cover…')
        const blob = await cropToJpeg(new Uint8Array(await coverPhoto.file.arrayBuffer()), cover.crop, cropOutputSize(cover.crop))
        const path = `covers/${me}/${recipeId}.jpg`
        const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', upsert: false })
        if (!error) coverPath = path
      }
      setBusy('Saving the recipe…')
      const { error } = await supabase.from('recipes').insert({
        id: recipeId,
        uploaded_by: me,
        filename: cookbookFilename(photos.map(p => p.file.name)),
        page_photos: paths,
        cover_path: coverPath,
        status: 'pending',
      })
      if (error) throw error
    } catch (err) {
      setBusy(null)
      const msg = String(err?.message ?? '')
      toast.error(
        /rate limit/i.test(msg) ? 'You have added 20 recipes in the last hour. Try again a bit later.'
          : /unsupported/.test(msg) ? "This browser can't open one of the photos. Try JPG photos, or Safari for HEIC."
            : `Could not add the recipe: ${msg || 'try again'}`,
      )
      return
    }
    setBusy(null)
    toast.success('Reading your recipe… it appears in the gallery in about a minute.')
    onAdded?.()
    onClose()
  }

  const coverPhoto = cover && photos.find(p => p.id === cover.photoId)
  const croppingPhoto = cropping && photos.find(p => p.id === cropping)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16" onClick={busy ? undefined : onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[560px] flex-col gap-4 rounded-[22px] border border-border bg-card p-6 text-card-foreground shadow-xl"
        role="dialog" aria-labelledby="cookbook-title"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="cookbook-title" className="text-[22px] font-bold">Add a recipe from cookbook photos</h2>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>

        {croppingPhoto ? (
          <CoverCropper
            photo={croppingPhoto}
            initial={cover?.photoId === cropping ? cover.crop : null}
            onDone={(crop) => { setCover({ photoId: cropping, crop }); setCropping(null) }}
            onCancel={() => setCropping(null)}
          />
        ) : (
          <>
            <p className="text-[13px] text-muted-foreground">
              Up to {MAX_COOKBOOK_PHOTOS} photos of one recipe, in reading order. Take them straight on, in good light. Gemini reads the
              recipe and, if printed, the book&apos;s title and page. Everyone in the app can see the photos, like PDFs.
            </p>

            {photos.length > 0 && (
              <ol className="space-y-2">
                {photos.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-[14px] border border-border p-2">
                    <Thumb url={p.url} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">Page {i + 1}</p>
                      <p className="truncate text-[12px] text-muted-foreground">{p.file.name}</p>
                      {cover?.photoId === p.id
                        ? <p className="text-[12px] font-semibold text-primary-text">Cover</p>
                        : <button type="button" onClick={() => setCropping(p.id)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary-text underline underline-offset-2"><Crop className="h-3 w-3" aria-hidden="true" />Use for the cover</button>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => setPhotos(l => moveItem(l, i, i - 1))} disabled={i === 0} aria-label="Move up" className="rounded-full p-2 hover:bg-accent disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" onClick={() => setPhotos(l => moveItem(l, i, i + 1))} disabled={i === photos.length - 1} aria-label="Move down" className="rounded-full p-2 hover:bg-accent disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" onClick={() => remove(p.id)} aria-label="Remove photo" className="rounded-full p-2 hover:bg-accent"><X className="h-4 w-4" /></button>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <input ref={inputRef} type="file" accept="image/*,.heic,.heif" multiple className="hidden" onChange={addFiles} />
            {photos.length < MAX_COOKBOOK_PHOTOS && (
              <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={Boolean(busy)} className="h-11 w-fit rounded-full px-4 font-semibold">
                <Plus className="h-4 w-4" /> {photos.length ? 'Add another photo' : 'Choose photos'}
              </Button>
            )}

            {photos.length > 0 && (
              <div className="flex items-center gap-3 rounded-[14px] bg-muted p-3 text-sm">
                {coverPhoto ? (
                  <>
                    <span className="flex-1">Cover: a box on page {photos.indexOf(coverPhoto) + 1}.</span>
                    <button type="button" onClick={() => setCropping(coverPhoto.id)} className="font-semibold text-primary-text underline underline-offset-2">Change</button>
                    <button type="button" onClick={() => setCover(null)} className="font-semibold text-primary-text underline underline-offset-2">No cover</button>
                  </>
                ) : (
                  <span className="flex-1 text-muted-foreground">No cover yet: tap “Use for the cover” on the photo that shows the dish, or add the recipe without one.</span>
                )}
              </div>
            )}

            {busy && <p className="flex items-center gap-2 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}

            <div className="flex gap-2">
              <Button type="button" onClick={submit} disabled={!photos.length || Boolean(busy)} className="h-11 rounded-full px-5 font-semibold">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />} Add recipe
              </Button>
              <Button type="button" variant="ghost" onClick={onClose} disabled={Boolean(busy)} className="h-11 rounded-full px-5">Cancel</Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
