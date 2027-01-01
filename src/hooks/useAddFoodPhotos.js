import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { FOOD_PHOTO_LIMIT, photoPlan } from '@/lib/foodPhotos'
import { readPhotoBatch, shrinkPhoto } from '@/lib/photoShrink'
import { addPhotoArgs, addedPhotosText, cellKey, foodPhotoErrorMessage, foodPhotoPaths, lookupCells } from '@/lib/foodPhotoUpload'
import { placeForSelected } from '@/lib/photoBatch'
import { addFoodPhoto, countMyFoodPhotos, getFoodPhotoDefault, placeSearch, suggestDishesInBackground } from '@/hooks/useFoodPhotos'

const WORKERS = 3
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Adding food photos (docs/adr/0012, F1d), shared by the Food photos card on the Social tab and the map page; the
// screen is AddFoodPhotos.jsx. Photos or a Google Photos ZIP: the browser reads each photo's location and date, sends
// only the location rounded to ~10 km to find the nearest city, shrinks the photo (no metadata) and uploads it. Photos
// without a place can get one by search, or are added without one (not on the map). Who sees new photos comes from
// Settings. onAdded() reloads the page's photos; onMap: the message says which photos are not on the map.
export function useAddFoodPhotos({ me, onAdded, onMap = false }) {
  const [step, setStep] = useState('idle') // idle | reading | finding | review | adding
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [batch, setBatch] = useState(null) // { items, unreadable, overLimit, visibility }
  const [selected, setSelected] = useState(() => new Set()) // ids chosen in the review list
  const [pickingForSelected, setPickingForSelected] = useState(false)
  const [confirmingSkip, setConfirmingSkip] = useState(false)

  // Previews of the chosen photos, freed when the batch is done or the page goes away.
  const previews = useRef([])
  const freePreviews = () => { previews.current.forEach(u => URL.revokeObjectURL(u)); previews.current = [] }
  useEffect(() => freePreviews, [])
  useEffect(() => { if (!batch) { setSelected(new Set()); setPickingForSelected(false); setConfirmingSkip(false) } }, [batch])

  async function choose(e) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    setStep('reading')
    const room = Math.max(0, FOOD_PHOTO_LIMIT - await countMyFoodPhotos(me))
    if (room === 0) { setStep('idle'); toast.error(foodPhotoErrorMessage('photo_limit')); return }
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
    let next = 0, done = 0, added = 0, withoutPlace = 0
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
        else { added++; if (!item.place) withoutPlace++ }
        setProgress({ done: ++done, total: items.length })
      }
    }
    await Promise.all(Array.from({ length: Math.min(WORKERS, items.length) }, worker))
    setBatch(null); setStep('idle'); freePreviews()
    await onAdded()
    if (added) toast.success(addedPhotosText({ added, withoutPlace, onMap }))
    for (const [message, n] of Object.entries(failures)) toast.error(`${plural(n, 'photo')} not added: ${message}`)
    // Dish suggestions (F3b): in the background; the owner picks one when they open a photo.
    if (addedIds.length) suggestDishesInBackground(addedIds).then(() => onAdded())
  }

  return {
    step, progress, batch, selected, setSelected, pickingForSelected, setPickingForSelected, confirmingSkip, setConfirmingSkip,
    choose, setPlace, removeFromBatch, placeForAllWithout, placeForChosen, leaveOut, cancel, addAll,
  }
}
