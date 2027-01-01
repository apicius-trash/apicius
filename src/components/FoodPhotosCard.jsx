import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Sparkles, Loader2, Lock, Map as MapIcon, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import CollapsibleCard from '@/components/CollapsibleCard'
import { Button } from '@/components/ui/button'
import { visibilityLabel } from '@/lib/foodPhotoUpload'
import { photoIdsWithSuggestions, suggestDishesInBackground, useFoodPhotos } from '@/hooks/useFoodPhotos'
import { useAddFoodPhotos } from '@/hooks/useAddFoodPhotos'
import { AddPhotosButton, AddPhotosSteps, Preview } from '@/components/AddFoodPhotos'
import { dishesTitle, photoDishes, photosNeedingDishes } from '@/lib/foodDishes'
import { photoCheckText } from '@/lib/foodMap'
import { PHOTO_SORTS, groupPhotosByPlace } from '@/lib/photoSort'
import FoodPhotoEditSheet from '@/components/FoodPhotoEditSheet'
import BulkUploadHelp from '@/components/BulkUploadHelp'

// Food photos on the Social tab (docs/adr/0012, F1d). Adding them is shared with the map page
// (useAddFoodPhotos, AddFoodPhotos). Below: my photos, sorted (newest first by default) and
// grouped by city; tap one to change its place or who can see it (FoodPhotoEditSheet, F1e), or
// delete it.

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function PhotoTile({ photo, groupName, onOpen, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const Icon = photo.visibility === 'friends' ? Users : photo.visibility === 'only_me' ? Lock : Users
  async function del() {
    setBusy(true)
    const ok = await onDelete(photo)
    if (!ok) { setBusy(false); setConfirming(false) }
  }
  return (
    <li className="space-y-1">
      <div className="relative">
        <button type="button" onClick={() => onOpen(photo)} aria-label={`Change ${photo.place_name ?? 'photo'}`} className="block w-full">
          <Preview url={photo.thumbUrl} className="aspect-square w-full" />
        </button>
        {confirming ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-black/60 p-2 text-white">
            <span className="text-sm font-semibold">Delete?</span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={del} className="h-8 rounded-full px-3">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Yes
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setConfirming(false)} className="h-8 rounded-full px-3">No</Button>
            </div>
          </div>
        ) : photo.check_status === 'held' ? null : (
          <button type="button" onClick={() => setConfirming(true)} aria-label="Delete photo" className="absolute right-1 top-1 rounded-full bg-black/55 p-1.5 text-white hover:bg-black/75">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {dishesTitle(photo) && (
        <p className="flex items-center gap-1 text-[12px] font-semibold">
          <span className="truncate">{dishesTitle(photo)}</span>
          {photoDishes(photo).some(d => d.from === 'ai') && <Sparkles className="h-3 w-3 shrink-0 text-primary-text" aria-label="AI estimate" />}
        </p>
      )}
      <p className={dishesTitle(photo) ? 'truncate text-[11px] text-muted-foreground' : 'truncate text-[12px] font-medium'}>{photo.place_name ?? 'No place'}</p>
      {photoCheckText(photo) && <p className="text-[11px] font-medium text-primary-text">{photoCheckText(photo)}</p>}
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Icon className="h-3 w-3" aria-hidden="true" />{visibilityLabel(photo.visibility, groupName)}{photo.taken_on ? ` · ${photo.taken_on}` : ''}
      </p>
    </li>
  )
}

export default function FoodPhotosCard({ groups = [] }) {
  const { me, photos, loading, reload, remove, update } = useFoodPhotos()
  const [editing, setEditing] = useState(null)
  const [sortId, setSortId] = useState('newest')
  // Dish suggestions for photos added before F3 (or whose suggestion failed): ids still to do.
  const [suggested, setSuggested] = useState(null) // Set of photo ids with saved suggestions
  const [dishProgress, setDishProgress] = useState(null) // { done, total } while suggesting
  const adder = useAddFoodPhotos({ me, onAdded: reload })
  const { step } = adder

  const photoGroups = useMemo(() => groupPhotosByPlace(photos, sortId), [photos, sortId])
  const groupNames = useMemo(() => Object.fromEntries(groups.map(g => [g.id, g.name])), [groups])
  useEffect(() => { if (me && !dishProgress) photoIdsWithSuggestions().then(setSuggested) }, [me, photos, dishProgress])
  const needDishes = suggested ? photosNeedingDishes(photos, suggested) : []

  async function suggestForExisting() {
    const ids = needDishes
    setDishProgress({ done: 0, total: ids.length })
    const { failed, limitHit } = await suggestDishesInBackground(ids, (done, total) => setDishProgress({ done, total }))
    setDishProgress(null)
    await reload()
    if (limitHit) toast.error('Stopped: you have asked for many dish suggestions today. Try the rest tomorrow.')
    else if (failed) toast.error(`${plural(failed, 'photo')} got no suggestions. Try again later.`)
    else toast.success('Dish suggestions are ready. Open a photo to pick its dish.')
  }

  return (
    <CollapsibleCard
      title={`Food photos${photos.length ? ` · ${photos.length}` : ''}`}
      forced={step !== 'idle' || dishProgress != null || editing != null}
      contentClassName="space-y-4"
      actions={(
        <>
          {step === 'idle' && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="h-10 rounded-full px-4 font-semibold">
                <Link to="/social/map"><MapIcon className="h-4 w-4" /> Open map</Link>
              </Button>
              <AddPhotosButton adder={adder} />
            </div>
          )}
        </>
      )}
    >
        {step === 'idle' && photos.length > 0 && <BulkUploadHelp />}
        {step === 'idle' && (dishProgress ? (
          <p className="flex items-center gap-2 rounded-[14px] bg-muted px-3 py-3 text-sm" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Suggesting dishes… {dishProgress.done} of {dishProgress.total}
          </p>
        ) : needDishes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-muted px-3 py-3">
            <p className="text-sm">{plural(needDishes.length, 'photo')} {needDishes.length === 1 ? 'has' : 'have'} no dish yet. Gemini can suggest some and tag each with its best guess, marked AI estimate.</p>
            <Button type="button" size="sm" variant="outline" onClick={suggestForExisting} className="rounded-full">
              <Sparkles className="h-3.5 w-3.5" /> Suggest dishes
            </Button>
          </div>
        ))}
        <AddPhotosSteps adder={adder} />

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : photos.length === 0 ? (
          step === 'idle' && (
            <div className="rounded-[14px] border border-dashed border-input px-4 py-6 text-center text-sm text-muted-foreground">
              <p>Add photos of food you&apos;ve eaten. Your friends see them unless you choose otherwise in Settings.</p>
              <p className="mt-2">Lots of photos in Google Photos, on a Mac or on your phone?</p>
              <BulkUploadHelp className="mt-1" />
            </div>
          )
        ) : (
          <div className="flex flex-col gap-4">
            {photos.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Sort</span>
                <select value={sortId} onChange={(e) => setSortId(e.target.value)}
                  className="h-9 rounded-full border border-input bg-card px-3 text-sm font-semibold">
                  {PHOTO_SORTS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
            )}
            {photoGroups.map(group => (
              <section key={group.key} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">
                  {group.label} <span className="font-normal text-muted-foreground">· {group.photos.length}</span>
                </h3>
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {group.photos.map(p => (
                    <PhotoTile key={p.id} photo={p} groupName={groupNames[p.group_id]} onOpen={setEditing} onDelete={async (photo) => {
                      const { message } = await remove(photo)
                      if (message) { toast.error(message); return false }
                      return true
                    }} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <FoodPhotoEditSheet
          photo={editing && (photos.find(p => p.id === editing.id) ?? editing)}
          groups={groups}
          onDishChanged={reload}
          onClose={() => setEditing(null)}
          onSave={async (photo, changes) => {
            const { message } = await update(photo, changes)
            if (message) { toast.error(message); return false }
            return true
          }}
        />
    </CollapsibleCard>
  )
}
