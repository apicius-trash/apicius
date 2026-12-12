import { useEffect, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import ReportItem from '@/components/ReportItem'
import { cookPhotoUrls, deleteCookPhoto, useCookPhotos } from '@/hooks/useCookPhotos'
import { useAuth } from '@/context/AuthContext'
import { cookPhotosLabel, cookPhotoTitle } from '@/lib/cookedThis'
import { photoCheckText } from '@/lib/foodMap'

// Photos people added when they logged a cook (docs/adr/0022), under the recipe's other photos. Tap one to
// see it full size, report it, or (your own) delete it. Hidden when there are none I may see.
export default function CookPhotoStrip({ recipeId, refresh = 0 }) {
  const { photos, reload } = useCookPhotos(recipeId, refresh)
  const [open, setOpen] = useState(null)
  if (photos.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-muted-foreground">{cookPhotosLabel(photos.length)}</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {photos.map(p => (
          <button key={p.id} type="button" onClick={() => setOpen(p)} aria-label={cookPhotoTitle(p)}
            className="h-20 w-20 shrink-0 overflow-hidden rounded-[12px] bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {p.thumbUrl && <img src={p.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
          </button>
        ))}
      </div>
      <PhotoSheet photo={open} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); reload() }} />
    </div>
  )
}

function PhotoSheet({ photo, onClose, onChanged }) {
  const { session } = useAuth()
  const mine = photo?.owner_id === session?.user?.id
  const [url, setUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setUrl(null)
    if (!photo) return undefined
    let live = true
    cookPhotoUrls([photo.photo_path]).then(u => { if (live) setUrl(u[photo.photo_path] ?? null) })
    return () => { live = false }
  }, [photo])

  async function remove() {
    if (!window.confirm('Delete this photo?')) return
    setBusy(true)
    const message = await deleteCookPhoto(photo)
    setBusy(false)
    if (message) { toast.error(message); return }
    toast.success('Photo deleted.')
    onChanged()
  }

  const status = photo ? photoCheckText(photo) : ''
  return (
    <Sheet open={Boolean(photo)} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        {photo && (
          <>
            <SheetHeader>
              <SheetTitle>{cookPhotoTitle(photo)}</SheetTitle>
              {status && <SheetDescription>{status}</SheetDescription>}
            </SheetHeader>
            <div className="space-y-3 px-4 pb-6">
              {url
                ? <img src={url} alt="" className="max-h-[75vh] w-full rounded-[14px] bg-muted object-contain" />
                : <div className="flex h-64 items-center justify-center rounded-[14px] bg-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}
              <ReportItem kind="cook_photo" item={photo} onReported={onChanged} />
              {mine && photo.check_status !== 'held' && (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={remove} className="rounded-full text-destructive hover:text-destructive">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete my photo
                </Button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
