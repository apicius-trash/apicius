import ReportItem from '@/components/ReportItem'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { AiBadge } from '@/components/DishSection'
import { recordPhotoView, signedUrls } from '@/hooks/useFoodMap'
import { useAuth } from '@/context/AuthContext'
import { useRecipePhotos } from '@/hooks/useRecipePhotos'
import { dishDetail } from '@/lib/foodDishes'
import { recipePhotoCaption, recipePhotosLabel, recipePhotoTitle } from '@/lib/recipePhotos'
import { shouldRecordView, viewCountText } from '@/lib/foodMap'

// Food map photos of this dish, under the recipe's cover (7 Dec 2026). Tap one to see it
// full size with whose it is, where and when. Hidden when there are none I may see.
export default function RecipePhotoStrip({ recipeId }) {
  const photos = useRecipePhotos(recipeId)
  const [open, setOpen] = useState(null)
  if (photos.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-muted-foreground">{recipePhotosLabel(photos.length)}</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {photos.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(p)}
            aria-label={`${recipePhotoTitle(p)}${recipePhotoCaption(p) ? `, ${recipePhotoCaption(p)}` : ''}`}
            className="h-20 w-20 shrink-0 overflow-hidden rounded-[12px] bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {p.thumbUrl && <img src={p.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
          </button>
        ))}
      </div>
      <PhotoSheet photo={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function PhotoSheet({ photo, onClose }) {
  const { session } = useAuth()
  const me = session?.user?.id
  const [url, setUrl] = useState(null)
  // Opening someone's photo counts as one view by me (the database ignores repeats).
  useEffect(() => {
    if (shouldRecordView(photo, me)) recordPhotoView(photo.id)
  }, [photo?.id, me]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setUrl(null)
    if (!photo) return undefined
    let live = true
    signedUrls([photo.photo_path]).then(u => { if (live) setUrl(u[photo.photo_path] ?? null) })
    return () => { live = false }
  }, [photo])
  const caption = photo ? recipePhotoCaption(photo) : ''
  return (
    <Sheet open={Boolean(photo)} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        {photo && (
          <>
            <SheetHeader>
              <SheetTitle>{recipePhotoTitle(photo)}</SheetTitle>
              {caption && <SheetDescription>{caption}</SheetDescription>}
            </SheetHeader>
            <div className="space-y-3 px-4 pb-6">
              {photo.dish_name && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                  <span>{photo.dish_name}{dishDetail(photo) && <span className="font-normal text-muted-foreground"> · {dishDetail(photo)}</span>}</span>
                  {photo.dish_from === 'ai' && <AiBadge />}
                </p>
              )}
              {viewCountText(photo.view_count) && <p className="text-[13px] text-muted-foreground">{viewCountText(photo.view_count)}</p>}
              {url
                ? <img src={url} alt="" className="max-h-[75vh] w-full rounded-[14px] bg-muted object-contain" />
                : <div className="flex h-64 items-center justify-center rounded-[14px] bg-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}
              <ReportItem kind="photo" item={photo} onReported={onClose} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
