import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { layers, namedFlavor } from '@protomaps/basemaps'

// Map setup shared by the food map page and the preview on the Social tab (7 Dec 2026):
// MapLibre GL with Protomaps tiles, the photo pins and their number bubbles.
export { MapLibreMap, NavigationControl }

export const KEY = import.meta.env.VITE_PROTOMAPS_KEY

// MapLibre 6 has no default export and loads its worker from next to its own file, which
// doesn't exist once Vite bundles it; so the worker file is shipped as an asset of ours.
setWorkerUrl(mapWorkerUrl)
const PIN = '#E39B4B'          // saffron, as the app's primary colour
const PIN_TEXT = '#2B1D12'     // espresso

export function mapStyle(dark) {
  const flavor = dark ? 'dark' : 'light'
  return {
    version: 8,
    glyphs: `${window.location.origin}/map-assets/fonts/{fontstack}/{range}.pbf`,
    sprite: `${window.location.origin}/map-assets/sprites/v4/${flavor}`,
    sources: {
      protomaps: {
        type: 'vector',
        url: `https://api.protomaps.com/tiles/v4.json?key=${KEY}`,
        attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: layers('protomaps', namedFlavor(flavor), { lang: 'en' }),
  }
}

export function addPhotoLayers(map, data) {
  map.addSource('places', {
    type: 'geojson',
    data,
    cluster: true,
    clusterRadius: 44,
    clusterMaxZoom: 11,
    clusterProperties: { photos: ['+', ['get', 'count']] },
  })
  map.addLayer({
    id: 'clusters', type: 'circle', source: 'places', filter: ['has', 'point_count'],
    paint: {
      'circle-color': PIN, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'photos'], 16, 10, 20, 50, 26],
    },
  })
  map.addLayer({
    id: 'cluster-count', type: 'symbol', source: 'places', filter: ['has', 'point_count'],
    layout: { 'text-field': ['to-string', ['get', 'photos']], 'text-font': ['Noto Sans Medium'], 'text-size': 13 },
    paint: { 'text-color': PIN_TEXT },
  })
  map.addLayer({
    id: 'place', type: 'circle', source: 'places', filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': PIN, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-radius': 13 },
  })
  map.addLayer({
    id: 'place-count', type: 'symbol', source: 'places', filter: ['!', ['has', 'point_count']],
    layout: { 'text-field': ['to-string', ['get', 'count']], 'text-font': ['Noto Sans Medium'], 'text-size': 12 },
    paint: { 'text-color': PIN_TEXT },
  })
}
