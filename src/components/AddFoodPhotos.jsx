import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Check, ImageOff, Loader2, MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FOOD_PHOTO_LIMIT } from '@/lib/foodPhotos'
import { dropSelected, dropWithoutPlace, groupByDay, toggleIds } from '@/lib/photoBatch'
import PlacePicker, { Attribution } from '@/components/PlacePicker'

// Adding food photos: the button, and the steps after choosing files (progress, the review list). Used by the Food
// photos card on the Social tab and by the map page; adder comes from useAddFoodPhotos.

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// A chosen photo shown large (whole photo, not cropped) while it gets a place.
function LargePreview({ url }) {
  const [broken, setBroken] = useState(false)
  return url && !broken
    ? <img src={url} alt="" onError={() => setBroken(true)} className="max-h-80 w-full rounded-[14px] bg-muted object-contain" />
    : null
}

export function Preview({ url, className = 'h-14 w-14' }) {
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

export function AddPhotosButton({ adder }) {
  const inputRef = useRef(null)
  return (
    <>
      <Button type="button" onClick={() => inputRef.current?.click()} className="h-10 rounded-full px-4 font-semibold">
        <Camera className="h-4 w-4" /> Add photos
      </Button>
      <input ref={inputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,.zip,application/zip" className="hidden" onChange={adder.choose} />
    </>
  )
}

/** Nothing while idle; then the progress line or the review list. */
export function AddPhotosSteps({ adder }) {
  const {
    step, progress, batch, selected, setSelected, pickingForSelected, setPickingForSelected, confirmingSkip, setConfirmingSkip,
    setPlace, removeFromBatch, placeForAllWithout, placeForChosen, leaveOut, cancel, addAll,
  } = adder
  const withPlace = batch?.items.filter(i => i.fromPhoto) ?? []
  const withoutPlace = batch?.items.filter(i => !i.fromPhoto) ?? []
  const byCity = Object.entries(withPlace.reduce((m, i) => ({ ...m, [i.place.label]: (m[i.place.label] ?? 0) + 1 }), {}))
  const pinned = batch?.items.filter(i => i.place).length ?? 0

  return (
    <>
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
    </>
  )
}
