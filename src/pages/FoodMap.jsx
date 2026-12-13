import ReportItem from '@/components/ReportItem'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, Loader2, MapPin, X } from 'lucide-react'
import { KEY, MapLibreMap, NavigationControl, addPhotoLayers, mapStyle } from '@/components/foodMapView'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useGroups } from '@/hooks/useGroups'
import { useSocial } from '@/hooks/useSocial'
import { useTheme } from '@/hooks/useTheme'
import { recordPhotoView, signedUrls, useFoodMap } from '@/hooks/useFoodMap'
import { filterMapPhotos, hideOwners, mapBounds, mapFilterOptions, mapTickList, onlyMe, peopleSummary, photosAt, placePoints, mapGestures, shouldRecordView, togglePerson, viewCountText } from '@/lib/foodMap'
import { dishDetail, tasteAtlasLink } from '@/lib/foodDishes'
import DishSection, { AiBadge } from '@/components/DishSection'
import FindRecipesSection from '@/components/FindRecipesSection'
import { photoRecipes } from '@/hooks/useFoodPhotos'

// The food map (docs/adr/0012, F2): food photos with a place that I may see, on a world map.
// Map: MapLibre GL with Protomaps tiles (hosted API, key in VITE_PROTOMAPS_KEY, restricted
// to our sites). Map fonts and icons are served from our own site (public/map-assets, from
// protomaps/basemaps-assets), so only Protomaps sees which areas are viewed. Places merge
// into a number bubble when zoomed out; tapping a place lists its photos; tapping a photo
// opens it with whose it is, the place and the date.

// Thumbnails for the place that was tapped.
function PlacePanel({ photos, onOpen, onClose }) {
  const [urls, setUrls] = useState({})
  useEffect(() => {
    let live = true
    signedUrls(photos.map(p => p.thumb_path)).then(u => { if (live) setUrls(u) })
    return () => { live = false }
  }, [photos])
  if (!photos.length) return null
  return (
    <div className="space-y-2 rounded-[14px] border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1 text-sm font-semibold">
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{photos[0].place_name}</span>
          <span className="shrink-0 font-normal text-muted-foreground">· {photos.length} {photos.length === 1 ? 'photo' : 'photos'}</span>
        </p>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {photos.map(p => (
          <li key={p.id} className="w-28 shrink-0">
            <button type="button" onClick={() => onOpen(p)} className="block w-full text-left">
              {urls[p.thumb_path]
                ? <img src={urls[p.thumb_path]} alt="" className="aspect-square w-full rounded-lg object-cover" />
                : <span className="block aspect-square w-full rounded-lg bg-muted" />}
              {p.dish_name && <span className="mt-1 block truncate text-[12px] font-semibold">{p.dish_from === 'ai' ? '✨ ' : ''}{p.dish_name}</span>}
              <span className={p.dish_name ? 'block truncate text-[11px]' : 'mt-1 block truncate text-[12px] font-medium'}>{p.owner_name}</span>
              {p.taken_on && <span className="block text-[11px] text-muted-foreground">{p.taken_on}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// mine: the photo is the viewer's own; then the sheet has the same Dish (Keep / Replace) and
// Recipes sections as the photo sheet on the Social tab, and onChanged reloads the map.
function PhotoSheet({ photo, onClose, mine = false, onChanged, me }) {
  const navigate = useNavigate()
  // Opening someone's photo counts as one view by me (the database ignores repeats).
  useEffect(() => {
    if (shouldRecordView(photo, me)) recordPhotoView(photo.id)
  }, [photo?.id, me]) // eslint-disable-line react-hooks/exhaustive-deps
  const [url, setUrl] = useState(null)
  const [recipes, setRecipes] = useState([]) // linked recipes I may see (F4)
  useEffect(() => {
    setUrl(null); setRecipes([])
    if (!photo) return undefined
    let live = true
    signedUrls([photo.photo_path]).then(u => { if (live) setUrl(u[photo.photo_path] ?? null) })
    photoRecipes(photo.id).then(rows => { if (live) setRecipes(rows.filter(r => r.recipe.status === 'ready')) })
    return () => { live = false }
    // Only a different photo reloads; the same photo refreshed (a dish saved) keeps its picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.id])
  return (
    <Sheet open={Boolean(photo)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        {photo && (
          <>
            <SheetHeader>
              <SheetTitle>{photo.owner_name === 'You' ? 'Your photo' : `${photo.owner_name}'s photo`}</SheetTitle>
              <SheetDescription>
                {photo.place_name}{photo.precision === 'exact' ? '' : ' (city)'}{photo.taken_on ? ` · ${photo.taken_on}` : ''}
                {viewCountText(photo.view_count) && <span className="block">{viewCountText(photo.view_count)}</span>}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-3 px-4 pb-6">
              {mine ? (
                <div className="space-y-5 pb-2">
                  <DishSection photo={photo} onChanged={onChanged} />
                  <FindRecipesSection photo={photo} />
                </div>
              ) : (
              <>
              {photo.dish_name && (
                <div>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    <span>{photo.dish_name}{dishDetail(photo) && <span className="font-normal text-muted-foreground"> · {dishDetail(photo)}</span>}</span>
                    {photo.dish_from === 'ai' && <AiBadge />}
                  </p>
                  <a href={tasteAtlasLink(photo.dish_name)} target="_blank" rel="noreferrer" className="text-[12px] underline">Look up on TasteAtlas</a>
                </div>
              )}
              {photo.dish_name && <FindRecipesSection photo={photo} mine={false} />}
              {!photo.dish_name && recipes.length > 0 && (
                <ul className="space-y-1">
                  {recipes.map(r => (
                    <li key={r.recipe_id}>
                      <button type="button" onClick={() => navigate('/recipes', { state: { openRecipeId: r.recipe_id } })}
                        className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-2">
                        <BookOpen className="h-4 w-4" aria-hidden="true" /> Recipe: {r.recipe.name ?? r.recipe.filename}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              </>
              )}
              {url
                ? <img src={url} alt="" className="max-h-[75vh] w-full rounded-[14px] bg-muted object-contain" />
                : <div className="flex h-64 items-center justify-center rounded-[14px] bg-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}
              {!mine && <ReportItem kind="photo" item={photo} onReported={() => { onClose(); onChanged?.() }} />}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

export default function FoodMap() {
  const { me, photos, loading, error, reload } = useFoodMap()
  const { groups } = useGroups()
  const { friends } = useSocial()
  const { theme } = useTheme()
  const [filter, setFilter] = useState('all')
  const [hidden, setHidden] = useState(() => new Set()) // unticked people
  const [selected, setSelected] = useState(null) // place key
  const [open, setOpen] = useState(null)         // photo
  const box = useRef(null)
  const mapRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()

  // Coming from a photo on the Social tab: open that photo once the photos are in.
  useEffect(() => {
    const id = location.state?.openPhotoId
    if (!id || loading) return
    const p = photos.find(x => x.id === id)
    if (p) setOpen(p)
    navigate(location.pathname, { replace: true, state: null })
  }, [location, loading, photos, navigate])

  const people = useMemo(() => mapTickList(friends, photos, me), [friends, photos, me])
  const options = useMemo(() => mapFilterOptions(groups), [groups])
  const shown = useMemo(() => hideOwners(filterMapPhotos(photos, filter, me, groups), hidden), [photos, filter, me, groups, hidden])
  const points = useMemo(() => placePoints(shown), [shown])
  const atPlace = useMemo(() => (selected ? photosAt(shown, selected) : []), [shown, selected])

  // The map itself; made again when the theme changes (the style has its own colours).
  useEffect(() => {
    if (!KEY || !box.current) return undefined
    const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
    const map = new MapLibreMap({
      container: box.current, style: mapStyle(theme === 'dark'), center: [10, 30], zoom: 1.3, attributionControl: { compact: true },
      ...mapGestures({ touch }),
      locale: { 'CooperativeGesturesHandler.MobileHelpText': 'Use two fingers to move the map' },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.on('load', () => {
      addPhotoLayers(map, { type: 'FeatureCollection', features: [] })
      mapRef.current = map
    })
    map.on('click', 'clusters', async (e) => {
      const f = e.features?.[0]
      if (!f) return
      const zoom = await map.getSource('places').getClusterExpansionZoom(f.properties.cluster_id)
      map.easeTo({ center: f.geometry.coordinates, zoom })
    })
    map.on('click', 'place', (e) => { const key = e.features?.[0]?.properties?.key; if (key) setSelected(key) })
    for (const id of ['clusters', 'place']) {
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = '' })
    }
    return () => { mapRef.current = null; map.remove() }
  }, [theme])

  // Show the filtered places and fit the map around them.
  useEffect(() => {
    function show() {
      const map = mapRef.current
      if (!map) return
      map.getSource('places')?.setData(points)
      const b = mapBounds(shown)
      if (b) map.fitBounds(b, { padding: 60, maxZoom: 10, duration: 600 })
    }
    if (mapRef.current) { show(); return undefined }
    // Not loaded yet: show once it is.
    const timer = setInterval(() => { if (mapRef.current) { clearInterval(timer); show() } }, 200)
    return () => clearInterval(timer)
  }, [points, shown, theme])

  useEffect(() => { setSelected(null) }, [filter, hidden])

  const placeCount = points.features.length
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4 p-4 lg:p-6">
      <div className="relative flex flex-wrap items-center gap-3">
        <Link to="/social" className="inline-flex items-center gap-1 text-sm font-semibold text-primary-text underline underline-offset-2">
          <ArrowLeft className="h-4 w-4" /> Social
        </Link>
        <h1 className="font-display text-[28px] font-bold">Food map</h1>
        <div className="flex-1" />
        <label htmlFor="map-filter" className="sr-only">Show photos from</label>
        <select id="map-filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-10 rounded-xl border border-input bg-card px-3 text-sm">
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <details className="sm:relative">
          <summary className="inline-flex h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-input bg-card px-3 text-sm">
            <span className="text-muted-foreground">People:</span> {peopleSummary(people, hidden, me)}
          </summary>
          <div className="absolute left-0 right-0 z-20 mt-2 rounded-xl border border-border bg-background p-3 shadow-lg sm:left-auto sm:w-64">
            <div className="mb-2 flex gap-2">
              <button type="button" onClick={() => setHidden(new Set())} className="min-h-9 flex-1 rounded-full border border-input px-3 text-sm font-semibold hover:bg-accent">Everyone</button>
              <button type="button" onClick={() => setHidden(onlyMe(people, me))} className="min-h-9 flex-1 rounded-full border border-input px-3 text-sm font-semibold hover:bg-accent">Only me</button>
            </div>
            <ul className="max-h-64 space-y-0.5 overflow-y-auto">
              {people.map(p => (
                <li key={p.id}>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-accent">
                    <input type="checkbox" checked={!hidden.has(p.id)} onChange={() => setHidden(h => togglePerson(h, p.id))} className="h-4 w-4" />
                    <span className="truncate">{p.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>

      {!KEY ? (
        <p className="rounded-[14px] border border-dashed border-input p-6 text-center text-sm text-muted-foreground">The map isn&apos;t set up yet (no map key).</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {loading ? 'Loading photos…' : error ? "Couldn't load the photos. Try again." : `${shown.length} ${shown.length === 1 ? 'photo' : 'photos'} in ${placeCount} ${placeCount === 1 ? 'place' : 'places'}`}
          </p>
          <div ref={box} className="h-[55dvh] min-h-[320px] sm:h-[calc(100dvh-260px)] sm:min-h-[360px] w-full overflow-hidden rounded-[14px] border border-border" />
          <PlacePanel photos={atPlace} onOpen={setOpen} onClose={() => setSelected(null)} />
        </>
      )}
      <PhotoSheet
        photo={open && (photos.find(p => p.id === open.id) ?? open)}
        mine={open?.owner_id === me}
        me={me}
        onChanged={reload}
        onClose={() => setOpen(null)}
      />
    </div>
  )
}
