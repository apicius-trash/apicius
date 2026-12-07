import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, MapPin } from 'lucide-react'
import { KEY, MapLibreMap, addPhotoLayers, mapStyle } from '@/components/foodMapView'
import { useTheme } from '@/hooks/useTheme'
import { signedUrls, useFoodMap } from '@/hooks/useFoodMap'
import { latestPhotoLines, mapBounds, mapSummaryText, newFromFriends, placePoints } from '@/lib/foodMap'

// The food map on the Social tab (7 Dec 2026): a small map you can't move (tapping it opens
// the full map) beside the newest photos from friends. Tapping a photo opens it on the map.
export default function SocialMapPreview() {
  const { me, photos, loading, error } = useFoodMap()
  const { theme } = useTheme()
  const box = useRef(null)
  const mapRef = useRef(null)
  const [urls, setUrls] = useState({})

  const points = useMemo(() => placePoints(photos), [photos])
  const latest = useMemo(() => newFromFriends(photos, me), [photos, me])
  const summary = mapSummaryText(photos)

  useEffect(() => {
    let live = true
    signedUrls(latest.map(p => p.thumb_path).filter(Boolean)).then(u => { if (live) setUrls(u) })
    return () => { live = false }
  }, [latest])

  useEffect(() => {
    if (!KEY || !box.current) return undefined
    const map = new MapLibreMap({
      container: box.current, style: mapStyle(theme === 'dark'), center: [10, 30], zoom: 1.1,
      interactive: false, attributionControl: { compact: true },
    })
    map.on('load', () => {
      addPhotoLayers(map, { type: 'FeatureCollection', features: [] })
      mapRef.current = map
    })
    return () => { mapRef.current = null; map.remove() }
  }, [theme])

  useEffect(() => {
    function show() {
      const map = mapRef.current
      if (!map) return
      map.getSource('places')?.setData(points)
      const b = mapBounds(photos)
      if (b) map.fitBounds(b, { padding: 30, maxZoom: 5, duration: 0 })
    }
    if (mapRef.current) { show(); return undefined }
    const timer = setInterval(() => { if (mapRef.current) { clearInterval(timer); show() } }, 200)
    return () => clearInterval(timer)
  }, [points, photos, theme])

  if (!KEY) return null

  return (
    <section aria-labelledby="social-map-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="social-map-title" className="font-display text-[22px] font-bold">Food map</h2>
        <p className="text-sm text-muted-foreground" role="status">
          {loading ? 'Loading…' : error ? "Couldn't load the map." : summary || 'No photos with a place yet.'}
        </p>
      </div>
      <div className="flex flex-col gap-4 md:flex-row">
        <Link to="/social/map" aria-label="Open the food map"
          className="group relative block h-[220px] w-full overflow-hidden rounded-[14px] border border-border md:h-[260px] md:flex-[3]">
          <div className="pointer-events-none absolute inset-0">
            <div ref={box} className="h-full w-full" />
          </div>
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-card px-3 py-1.5 text-sm font-semibold text-primary-text shadow group-hover:underline">
            <MapPin className="h-4 w-4" /> Open the map
          </span>
        </Link>
        <div className="flex min-w-0 flex-col gap-2 md:flex-[2]">
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-secondary">New from friends</h3>
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
          ) : latest.length === 0 ? (
            <p className="rounded-[14px] border border-dashed border-input p-4 text-sm text-muted-foreground">
              No photos from friends yet. Photos with a place show up here and on the map.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {latest.map(p => {
                const { title, detail } = latestPhotoLines(p)
                return (
                  <li key={p.id}>
                    <Link to="/social/map" state={{ openPhotoId: p.id }}
                      className="flex items-center gap-3 rounded-[14px] border border-border bg-card p-2 hover:bg-muted">
                      {urls[p.thumb_path] ? (
                        <img src={urls[p.thumb_path]} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="h-14 w-14 shrink-0 rounded-lg bg-muted" aria-hidden="true" />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{title}</span>
                        <span className="block truncate text-[13px] text-muted-foreground">{detail}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
