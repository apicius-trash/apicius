import { useEffect, useRef, useState } from 'react'
import { Camera, ChefHat, Loader2, Star, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useAuth } from '@/context/AuthContext'
import { useCookedThis } from '@/hooks/useCookedThis'
import { addCookPhoto, checkCookPhoto } from '@/hooks/useCookPhotos'
import { COMMENT_MAX, checkCookInput, cookPhotoPaths, cookSavedMessage, pickPhotoFiles } from '@/lib/cookedThis'
import { foodPhotoErrorMessage } from '@/lib/foodPhotoUpload'
import { shrinkPhoto } from '@/lib/photoShrink'

// "I cooked this" (docs/adr/0022): a tap logs a cook that counts as a Yes, with an optional rating, an
// optional comment for Everyone and up to 3 photos of the result. A second tap the same day updates the
// day's cook instead of adding one. Photos are shrunk here (no metadata) and checked before others see them.
export default function CookedThisButton({ recipe, onLogged }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const { loggedToday, log, loadRoom } = useCookedThis(recipe.id)
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [room, setRoom] = useState(0)
  const [picked, setPicked] = useState([]) // [{ file, url }]
  const input = useRef(null)

  useEffect(() => () => picked.forEach(p => URL.revokeObjectURL(p.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  if (recipe.status !== 'ready') return null
  const checked = checkCookInput({ rating: rating || null, comment: text })
  const left = Math.max(0, room - picked.length)

  function openSheet() {
    setOpen(true)
    loadRoom().then(setRoom)
  }

  function close() {
    picked.forEach(p => URL.revokeObjectURL(p.url))
    setOpen(false); setRating(0); setText(''); setMessage(''); setPicked([])
  }

  function onPick(e) {
    const { files, skipped } = pickPhotoFiles(e.target.files, left)
    e.target.value = ''
    if (skipped > 0) toast.info(left === 0 ? 'No more photos fit today.' : `Only ${left} more ${left === 1 ? 'photo fits' : 'photos fit'}.`)
    setPicked(prev => [...prev, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))])
  }

  function dropPicked(url) {
    URL.revokeObjectURL(url)
    setPicked(prev => prev.filter(p => p.url !== url))
  }

  async function uploadPhotos(cookId) {
    let added = 0
    const failures = {}
    for (const { file } of picked) {
      let failure
      try {
        const { full, thumb } = await shrinkPhoto(new Uint8Array(await file.arrayBuffer()))
        const result = await addCookPhoto({ cookId, paths: cookPhotoPaths(me, crypto.randomUUID()), full, thumb })
        if (result.message) failure = result.message
        else { added++; checkCookPhoto(result.id) }
      } catch (err) {
        failure = foodPhotoErrorMessage(err?.message)
      }
      if (failure) failures[failure] = (failures[failure] ?? 0) + 1
    }
    return { added, failures }
  }

  async function save() {
    if (!checked.ok) { setMessage(checked.message); return }
    setBusy(true)
    const result = await log(checked.rating, checked.comment)
    if (!result.ok) { setBusy(false); setMessage(result.message); return }
    const { added, failures } = picked.length > 0 && result.cookId ? await uploadPhotos(result.cookId) : { added: 0, failures: {} }
    setBusy(false)
    toast.success(cookSavedMessage({ rating: checked.rating, photos: added, again: result.again }))
    for (const [why, n] of Object.entries(failures)) toast.error(`${n} ${n === 1 ? 'photo' : 'photos'} not added: ${why}`)
    close()
    onLogged?.()
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={openSheet} className="h-11 self-start rounded-full px-5 font-semibold">
        <ChefHat className="h-4 w-4" aria-hidden="true" /> {loggedToday ? 'Update today’s cook' : 'I cooked this'}
      </Button>
      <Sheet open={open} onOpenChange={(o) => { if (!o && !busy) close() }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{loggedToday ? 'Update today’s cook' : 'I cooked this'}</SheetTitle>
            <SheetDescription>
              {loggedToday
                ? 'You already logged this recipe today. A new rating replaces the old one; a comment and photos are added.'
                : 'This counts as a cook. Rating, comment and photos are optional.'}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-6">
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating (optional)">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? '' : 's'}`}
                  onClick={() => setRating(r => (r === n ? 0 : n))} className="p-0.5">
                  <Star className={`h-8 w-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'}`} />
                </button>
              ))}
              <span className="ml-2 text-xs text-muted-foreground">optional</span>
            </div>
            <textarea rows={4} value={text} onChange={(e) => { setText(e.target.value); setMessage('') }} maxLength={COMMENT_MAX + 50}
              placeholder="Add a comment for everyone (optional)…" aria-label="Comment (optional)"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />

            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {picked.map(p => (
                  <div key={p.url} className="relative h-20 w-20 overflow-hidden rounded-[12px] bg-muted">
                    <img src={p.url} alt="" className="h-full w-full object-cover" />
                    <button type="button" onClick={() => dropPicked(p.url)} disabled={busy} aria-label="Remove this photo"
                      className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {left > 0 && (
                  <button type="button" onClick={() => input.current?.click()} disabled={busy}
                    className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-input text-xs text-muted-foreground hover:bg-accent">
                    <Camera className="h-5 w-5" aria-hidden="true" /> Add photo
                  </button>
                )}
              </div>
              <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={onPick} />
              <p className="text-xs text-muted-foreground">
                {left > 0 || picked.length > 0
                  ? 'Photos of your dish show to anyone who can see this recipe, once they are checked. Location and other file details are removed.'
                  : 'No more photos fit for this cook today.'}
              </p>
            </div>

            {(message || !checked.ok) && <p className="text-sm text-destructive" role="alert">{message || checked.message}</p>}
            <div className="flex gap-2">
              <Button type="button" className="h-11 rounded-full px-5" disabled={busy || !checked.ok} onClick={save}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} {loggedToday ? 'Update' : 'Log it'}
              </Button>
              <Button type="button" variant="outline" className="h-11 rounded-full px-5" disabled={busy} onClick={close}>Cancel</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
