import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Check, ImageOff, Sparkles, Loader2, Lock, Map as MapIcon, MapPin, Trash2, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { FOOD_PHOTO_LIMIT, photoPlan } from '@/lib/foodPhotos'
import { readPhotoBatch, shrinkPhoto } from '@/lib/photoShrink'
import { addPhotoArgs, cellKey, foodPhotoErrorMessage, foodPhotoPaths, lookupCells, visibilityLabel } from '@/lib/foodPhotoUpload'
import { addFoodPhoto, getFoodPhotoDefault, photoIdsWithSuggestions, placeSearch, suggestDishesInBackground, useFoodPhotos } from '@/hooks/useFoodPhotos'
import { dishesTitle, photoDishes, photosNeedingDishes } from '@/lib/foodDishes'
import { photoCheckText } from '@/lib/foodMap'
import { PHOTO_SORTS, groupPhotosByPlace } from '@/lib/photoSort'
import { dropSelected, dropWithoutPlace, groupByDay, placeForSelected, toggleIds } from '@/lib/photoBatch'
import FoodPhotoEditSheet from '@/components/FoodPhotoEditSheet'
import BulkUploadHelp from '@/components/BulkUploadHelp'
import PlacePicker, { Attribution } from '@/components/PlacePicker'

// Food photos on the Social tab (docs/adr/0012, F1d). Add photos or a Google Photos ZIP; the
// browser reads each photo's location and date, sends only the location rounded to ~10 km to
// find the nearest city, shrinks the photo (no metadata) and uploads it. Photos without a
// place can get one by search, or are added without one (not on the map). Who sees new photos
// comes from Settings. Below: my photos, sorted (newest first by default) and grouped by city; tap one to change its place or who can
// see it (FoodPhotoEditSheet, F1e), or delete it.

const WORKERS = 3
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// A chosen photo shown large (whole photo, not cropped) while it gets a place.
function LargePreview({ url }) {
  const [broken, setBroken] = useState(false)
  return url && !broken
    ? <img src={url} alt="" onError={() => setBroken(true)} className="max-h-80 w-full rounded-[14px] bg-muted object-contain" />
    : null
}

function Preview({ url, className = 'h-14 w-14' }) {
  const [broken, setBroken] = useState(false)
  return url && !broken
    ? <img src={url} alt="" onError={() => setBroken(true)} className={`${className} shrink-0 rounded-lg object-cover`} />
    : <span className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-muted`}><ImageOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" /></span>
}

// One photo without a place in the review list. The preview is 96 px; while a place is being
// added it shows full width (up to 320 px tall) so you can see which photo you're pinning.
function NoPlaceRow({ item, onSetPlace, onRemove, selected, onToggle }) {
  const [picking, setPicking] = useState(false)
  const [big, setBig] = useState(false)
  // The photo shows full width while it is opened (tap the thumbnail) or getting a place.
  const open = (picking && !item.place) || big
  return (
    <li className="space-y-2 py-2">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${item.name}`} className="h-4 w-4 shrink-0 accent-primary" />
        {!open && (
          <button type="button" onClick={() => setBig(true)} aria-label={`Show ${item.name} larger`} className="shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-ring">
            <Preview url={item.previewUrl} className="h-24 w-24" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.name}</p>
          <p className="text-[12px] text-muted-foreground">
            {item.place ? <><MapPin className="mr-1 inline h-3 w-3" aria-hidden="true" />{item.place.label}</> : item.lookupFailed ? 'No place found' : 'No location in the photo'}
            {item.exif?.takenOn ? ` · ${item.exif.takenOn}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {item.place ? (
            <button type="button" onClick={() => onSetPlace(null)} className="text-[13px] font-semibold text-primary-text underline underline-offset-2">Remove place</button>
          ) : !picking && (
            <button type="button" onClick={() => setPicking(true)} className="text-[13px] font-semibold text-primary-text underline underline-offset-2">Add a place</button>
          )}
          <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive">
            <X className="h-3.5 w-3.5" aria-hidden="true" /> Don&apos;t add
          </button>
        </div>
      </div>
      {open && (
        <div className="space-y-1">
          <button type="button" onClick={() => setBig(false)} aria-label="Show smaller" className="block w-full">
            <LargePreview url={item.previewUrl} />
          </button>
          {big && !picking && <p className="text-center text-[12px] text-muted-foreground">Tap the photo to make it small again.</p>}
        </div>
      )}
      {picking && !item.place && <PlacePicker onPick={(p) => { onSetPlace(p); setPicking(false); setBig(false) }} onCancel={() => { setPicking(false); setBig(false) }} />}
    </li>
  )
}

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
  const inputRef = useRef(null)
  const [step, setStep] = useState('idle') // idle | reading | finding | review | adding
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [batch, setBatch] = useState(null) // { items, unreadable, overLimit, visibility }
  // Dish suggestions for photos added before F3 (or whose suggestion failed): ids still to do.
  const [suggested, setSuggested] = useState(null) // Set of photo ids with saved suggestions
  const [selected, setSelected] = useState(() => new Set()) // ids chosen in the review list
  const [pickingForSelected, setPickingForSelected] = useState(false)
  const [confirmingSkip, setConfirmingSkip] = useState(false)
  const [dishProgress, setDishProgress] = useState(null) // { done, total } while suggesting

  const photoGroups = useMemo(() => groupPhotosByPlace(photos, sortId), [photos, sortId])
  const groupNames = useMemo(() => Object.fromEntries(groups.map(g => [g.id, g.name])), [groups])
  const room = Math.max(0, FOOD_PHOTO_LIMIT - photos.length)

  // Previews of the chosen photos, freed when the batch is done or the card goes away.
  const previews = useRef([])
  const freePreviews = () => { previews.current.forEach(u => URL.revokeObjectURL(u)); previews.current = [] }
  useEffect(() => freePreviews, [])
  useEffect(() => { if (!batch) { setSelected(new Set()); setPickingForSelected(false); setConfirmingSkip(false) } }, [batch])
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

  async function choose(e) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    if (room === 0) { toast.error(foodPhotoErrorMessage('photo_limit')); return }
    setStep('reading')
    const [read, visibility] = await Promise.all([readPhotoBatch(files), getFoodPhotoDefault()])
    const plan = photoPlan(read, { room })
    const ready = [...plan.withLocation, ...plan.withoutLocation]
    if (!ready.length) {
      setStep('idle')
      toast.error(plan.unreadable.length ? "Those files couldn't be read as photos." : 'No photos found. Choose JPG, PNG, HEIC or a ZIP of photos.')
      return
    }

    // Find the city for each rounded location, one at a time (the server keeps the place service's pace).
    const cells = lookupCells(plan.withLocation)
    const places = {}
    setStep('finding'); setProgress({ done: 0, total: cells.length })
    let stopped = null
    for (const [i, cell] of cells.entries()) {
      if (stopped) break
      let answer = await placeSearch({ mode: 'reverse', lat: cell.lat, lon: cell.lon })
      if (answer?.message === foodPhotoErrorMessage('busy')) {
        await new Promise(r => setTimeout(r, 2000))
        answer = await placeSearch({ mode: 'reverse', lat: cell.lat, lon: cell.lon })
      }
      if (answer?.message) { places[cell.key] = undefined; if (answer.message === foodPhotoErrorMessage('too_many')) stopped = answer.message }
      else places[cell.key] = answer?.place ?? null
      setProgress({ done: i + 1, total: cells.length })
    }
    if (stopped) toast.error(stopped)

    const items = ready.map((item) => {
      const key = item.exif.gps ? cellKey(item.exif.gps) : null
      const place = key ? places[key] ?? null : null
      return {
        ...item,
        id: crypto.randomUUID(),
        place,
        fromPhoto: Boolean(place),
        lookupFailed: Boolean(key && !place),
        previewUrl: (() => { const u = URL.createObjectURL(new Blob([item.bytes])); previews.current.push(u); return u })(),
      }
    })
    setBatch({ items, unreadable: plan.unreadable.length, overLimit: plan.overLimit, visibility })
    setStep('review')
  }

  function setPlace(id, place) {
    setBatch(b => ({ ...b, items: b.items.map(i => (i.id === id ? { ...i, place } : i)) }))
  }
  // Leaves one photo out of this batch; cancels the batch when none are left.
  function removeFromBatch(id) {
    const left = batch.items.filter(i => i.id !== id)
    if (!left.length) { cancel(); return }
    setBatch(b => ({ ...b, items: b.items.filter(i => i.id !== id) }))
  }
  function placeForAllWithout(place) {
    setBatch(b => ({ ...b, items: b.items.map(i => (!i.fromPhoto && !i.place ? { ...i, place } : i)) }))
  }

  // Choosing several photos without a place (the logic is in src/lib/photoBatch.js).
  function placeForChosen(place) {
    setBatch(b => ({ ...b, items: placeForSelected(b.items, selected, place) }))
    setSelected(new Set()); setPickingForSelected(false)
  }
  function leaveOut(next) {
    if (!next.length) { cancel(); return }
    setBatch(b => ({ ...b, items: next }))
    setSelected(new Set()); setPickingForSelected(false); setConfirmingSkip(false)
  }

  function cancel() { setBatch(null); setStep('idle'); freePreviews() }

  async function addAll() {
    const items = batch.items
    setStep('adding'); setProgress({ done: 0, total: items.length })
    let next = 0, done = 0, added = 0
    const addedIds = []
    const failures = {}
    let limitHit = false
    async function worker() {
      while (next < items.length && !limitHit) {
        const item = items[next++]
        let message
        try {
          const { full, thumb } = await shrinkPhoto(item.bytes)
          const paths = foodPhotoPaths(me, crypto.randomUUID())
          const args = addPhotoArgs({ paths, place: item.place, takenOn: item.exif.takenOn, visibility: batch.visibility })
          const result = await addFoodPhoto({ paths, full, thumb, args })
          message = result.message
          if (result.id) addedIds.push(result.id)
          if (result.code && /photo_limit/.test(result.code)) limitHit = true
        } catch (err) {
          message = foodPhotoErrorMessage(err?.message)
        }
        if (message) failures[message] = (failures[message] ?? 0) + 1
        else added++
        setProgress({ done: ++done, total: items.length })
      }
    }
    await Promise.all(Array.from({ length: Math.min(WORKERS, items.length) }, worker))
    setBatch(null); setStep('idle'); freePreviews()
    await reload()
    if (added) toast.success(`Added ${plural(added, 'photo')}.`)
    for (const [message, n] of Object.entries(failures)) toast.error(`${plural(n, 'photo')} not added: ${message}`)
    // Dish suggestions (F3b): in the background; the owner picks one when they open a photo.
    if (addedIds.length) suggestDishesInBackground(addedIds).then(() => reload())
  }

  const withPlace = batch?.items.filter(i => i.fromPhoto) ?? []
  const withoutPlace = batch?.items.filter(i => !i.fromPhoto) ?? []
  const byCity = Object.entries(withPlace.reduce((m, i) => ({ ...m, [i.place.label]: (m[i.place.label] ?? 0) + 1 }), {}))
  const pinned = batch?.items.filter(i => i.place).length ?? 0

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-[28px]">Food photos{photos.length ? ` · ${photos.length}` : ''}</CardTitle>
        {step === 'idle' && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="h-10 rounded-full px-4 font-semibold">
              <Link to="/social/map"><MapIcon className="h-4 w-4" /> Open map</Link>
            </Button>
            <Button type="button" onClick={() => inputRef.current?.click()} className="h-10 rounded-full px-4 font-semibold">
              <Camera className="h-4 w-4" /> Add photos
            </Button>
          </div>
        )}
        <input ref={inputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,.zip,application/zip" className="hidden" onChange={choose} />
      </CardHeader>
      <CardContent className="space-y-4">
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
        {(step === 'reading' || step === 'finding' || step === 'adding') && (
          <p className="flex items-center gap-2 rounded-[14px] bg-muted px-3 py-3 text-sm" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            {step === 'reading' && 'Reading photos on this device…'}
            {step === 'finding' && `Finding places… ${progress.done} of ${progress.total}`}
            {step === 'adding' && `Adding photos… ${progress.done} of ${progress.total}`}
          </p>
        )}

        {step === 'review' && batch && (
          <div className="space-y-4 rounded-[14px] border border-input p-4">
            <div className="space-y-1 text-sm">
              <p className="font-semibold">{plural(batch.items.length, 'photo')} to add: {pinned} with a place, {batch.items.length - pinned} without.</p>
              {batch.unreadable > 0 && <p className="text-muted-foreground">{plural(batch.unreadable, 'file')} couldn&apos;t be read and will be left out.</p>}
              {batch.overLimit > 0 && <p className="text-muted-foreground">{plural(batch.overLimit, 'photo')} left out: you can keep {FOOD_PHOTO_LIMIT}.</p>}
              <p className="text-muted-foreground">
                Visible to: <span className="font-medium text-foreground">{batch.visibility === 'only_me' ? 'only you' : 'your friends'}</span>{' '}
                (<Link to="/settings" className="underline">change in Settings</Link>)
              </p>
            </div>

            {byCity.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Places from the photos (nearest city)</p>
                <ul className="flex flex-wrap gap-2">
                  {byCity.map(([label, n]) => (
                    <li key={label} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-[13px]">
                      <MapPin className="h-3 w-3" aria-hidden="true" />{label} · {n}
                    </li>
                  ))}
                </ul>
                <Attribution />
              </div>
            )}

            {withoutPlace.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Without a place · {withoutPlace.length}</p>
                <p className="text-[13px] text-muted-foreground">Add a place to put a photo on the map, or add it without one; you can add a place later.</p>
                <p className="text-[13px] text-muted-foreground">Photos saved from Google Photos or sent through WhatsApp often lose their location. You can add it here.</p>
                {withoutPlace.length > 1 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-primary-text">Same place for all of them</summary>
                    <div className="mt-2"><PlacePicker autoFocus={false} onPick={placeForAllWithout} /></div>
                  </details>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                  <label className="inline-flex items-center gap-2 font-semibold">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={withoutPlace.every(i => selected.has(i.id))}
                      onChange={() => setSelected(toggleIds(selected, withoutPlace.map(i => i.id)))} />
                    Select all
                  </label>
                  {withoutPlace.some(i => !i.place) && (confirmingSkip ? (
                    <span className="inline-flex items-center gap-2">
                      Leave out {plural(withoutPlace.filter(i => !i.place).length, 'photo')} without a place?
                      <Button type="button" size="sm" variant="destructive" className="h-7 rounded-full px-3" onClick={() => leaveOut(dropWithoutPlace(batch.items))}>Yes</Button>
                      <Button type="button" size="sm" variant="secondary" className="h-7 rounded-full px-3" onClick={() => setConfirmingSkip(false)}>No</Button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmingSkip(true)} className="font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive">
                      Don&apos;t add any without a place
                    </button>
                  ))}
                </div>
                {selected.size > 0 && (
                  <div className="space-y-2 rounded-[14px] bg-muted p-3">
                    <p className="text-[13px] font-semibold">{selected.size} selected</p>
                    <div className="flex flex-wrap gap-3 text-[13px]">
                      <button type="button" onClick={() => setPickingForSelected(v => !v)} className="font-semibold text-primary-text underline underline-offset-2">Add a place to selected</button>
                      <button type="button" onClick={() => leaveOut(dropSelected(batch.items, selected))} className="font-semibold text-muted-foreground underline underline-offset-2 hover:text-destructive">Don&apos;t add selected</button>
                      <button type="button" onClick={() => setSelected(new Set())} className="font-semibold text-muted-foreground underline underline-offset-2">Clear</button>
                    </div>
                    {pickingForSelected && <PlacePicker autoFocus={false} onPick={placeForChosen} onCancel={() => setPickingForSelected(false)} />}
                  </div>
                )}
                {groupByDay(withoutPlace).map(group => (
                  <div key={group.key}>
                    <label className="flex items-center gap-2 pt-2 text-[13px] font-semibold">
                      <input type="checkbox" className="h-4 w-4 accent-primary" checked={group.items.every(i => selected.has(i.id))}
                        onChange={() => setSelected(toggleIds(selected, group.items.map(i => i.id)))} />
                      {group.label} · {plural(group.items.length, 'photo')}
                    </label>
                    <ul className="divide-y divide-border">
                      {group.items.map(item => (
                        <NoPlaceRow key={item.id} item={item} selected={selected.has(item.id)}
                          onToggle={() => setSelected(toggleIds(selected, [item.id]))}
                          onSetPlace={(p) => setPlace(item.id, p)} onRemove={() => removeFromBatch(item.id)} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={addAll} className="h-10 rounded-full px-5 font-semibold">
                <Check className="h-4 w-4" /> Add {plural(batch.items.length, 'photo')}
              </Button>
              <Button type="button" variant="outline" onClick={cancel} className="h-10 rounded-full px-4">
                <X className="h-4 w-4" /> Cancel
              </Button>
            </div>
          </div>
        )}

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
      </CardContent>
    </Card>
  )
}
