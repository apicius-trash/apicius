// Sorting and grouping my food photos in Settings (decided 11 Dec 2026). Pure; tested in
// src/tests/photoSort.test.js.

export const PHOTO_SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'place', label: 'Place A-Z' },
  { id: 'country', label: 'Country A-Z' },
  { id: 'continent', label: 'Continent A-Z' },
]

export const NO_PLACE = 'No place'
export const OTHER_CONTINENT = 'Other'

// Continents by country name, as the place search returns them in English (docs/adr/0012). A country
// missing here is grouped under 'Other'. Turkey, Cyprus and Russia are placed where most sources do.
const CONTINENTS = {
  Africa: ['Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon', 'Central African Republic', 'Chad', 'Comoros', 'Congo', 'Democratic Republic of the Congo', 'Djibouti', 'Egypt', 'Equatorial Guinea', 'Eritrea', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Ghana', 'Guinea', 'Guinea-Bissau', 'Ivory Coast', 'Kenya', 'Lesotho', 'Liberia', 'Libya', 'Madagascar', 'Malawi', 'Mali', 'Mauritania', 'Mauritius', 'Morocco', 'Mozambique', 'Namibia', 'Niger', 'Nigeria', 'Rwanda', 'Sao Tome and Principe', 'Senegal', 'Seychelles', 'Sierra Leone', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'Tanzania', 'Togo', 'Tunisia', 'Uganda', 'Zambia', 'Zimbabwe'],
  Asia: ['Afghanistan', 'Armenia', 'Azerbaijan', 'Bahrain', 'Bangladesh', 'Bhutan', 'Brunei', 'Cambodia', 'China', 'Georgia', 'Hong Kong', 'India', 'Indonesia', 'Iran', 'Iraq', 'Israel', 'Japan', 'Jordan', 'Kazakhstan', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Lebanon', 'Macao', 'Malaysia', 'Maldives', 'Mongolia', 'Myanmar', 'Nepal', 'North Korea', 'Oman', 'Pakistan', 'Palestine', 'Philippines', 'Qatar', 'Saudi Arabia', 'Singapore', 'South Korea', 'Sri Lanka', 'Syria', 'Taiwan', 'Tajikistan', 'Thailand', 'Timor-Leste', 'Turkey', 'Turkmenistan', 'United Arab Emirates', 'Uzbekistan', 'Vietnam', 'Yemen'],
  Europe: ['Albania', 'Andorra', 'Austria', 'Belarus', 'Belgium', 'Bosnia and Herzegovina', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Kosovo', 'Latvia', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Malta', 'Moldova', 'Monaco', 'Montenegro', 'Netherlands', 'North Macedonia', 'Norway', 'Poland', 'Portugal', 'Romania', 'Russia', 'San Marino', 'Serbia', 'Slovakia', 'Slovenia', 'Spain', 'Sweden', 'Switzerland', 'Ukraine', 'United Kingdom', 'Vatican City'],
  'North America': ['Antigua and Barbuda', 'Bahamas', 'Barbados', 'Belize', 'Canada', 'Costa Rica', 'Cuba', 'Dominica', 'Dominican Republic', 'El Salvador', 'Greenland', 'Grenada', 'Guatemala', 'Haiti', 'Honduras', 'Jamaica', 'Mexico', 'Nicaragua', 'Panama', 'Puerto Rico', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Trinidad and Tobago', 'United States'],
  Oceania: ['Australia', 'Fiji', 'Kiribati', 'Marshall Islands', 'Micronesia', 'Nauru', 'New Zealand', 'Palau', 'Papua New Guinea', 'Samoa', 'Solomon Islands', 'Tonga', 'Tuvalu', 'Vanuatu'],
  'South America': ['Argentina', 'Bolivia', 'Brazil', 'Chile', 'Colombia', 'Ecuador', 'Guyana', 'Paraguay', 'Peru', 'Suriname', 'Uruguay', 'Venezuela'],
}

// Other names the same countries go by.
const ALIASES = {
  usa: 'United States', us: 'United States', 'united states of america': 'United States',
  uk: 'United Kingdom', 'great britain': 'United Kingdom', england: 'United Kingdom', scotland: 'United Kingdom', wales: 'United Kingdom', 'northern ireland': 'United Kingdom',
  'czech republic': 'Czechia', türkiye: 'Turkey', turkiye: 'Turkey', 'republic of korea': 'South Korea', korea: 'South Korea',
  russia: 'Russia', 'russian federation': 'Russia', 'cote d\'ivoire': 'Ivory Coast', 'côte d\'ivoire': 'Ivory Coast',
  burma: 'Myanmar', 'the netherlands': 'Netherlands', holland: 'Netherlands', 'cape verde': 'Cabo Verde', swaziland: 'Eswatini',
  'east timor': 'Timor-Leste', 'viet nam': 'Vietnam', 'hong kong sar china': 'Hong Kong', 'macau': 'Macao', 'democratic republic of congo': 'Democratic Republic of the Congo',
  'republic of the congo': 'Congo', 'the bahamas': 'Bahamas', 'the gambia': 'Gambia', 'north macedonia': 'North Macedonia', macedonia: 'North Macedonia',
}

const CONTINENT_OF = new Map()
for (const [continent, countries] of Object.entries(CONTINENTS)) for (const c of countries) CONTINENT_OF.set(c.toLowerCase(), continent)

/** The last part of a place name ("Bangkok, Thailand" gives Thailand); the whole name when it has one part; null for none. */
export function countryOf(placeName) {
  if (typeof placeName !== 'string') return null
  const parts = placeName.split(',').map(x => x.trim()).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : null
}

/** The continent of a country name (alternative names and any letter case accepted), or null when unknown. */
export function continentOf(country) {
  if (typeof country !== 'string') return null
  const key = country.trim().toLowerCase()
  return CONTINENT_OF.get(key) ?? CONTINENT_OF.get((ALIASES[key] ?? '').toLowerCase()) ?? null
}

// The date a photo counts as taken: the date taken, else the date it was added (YYYY-MM-DD, sorts as text).
const dayOf = (p) => p.taken_on || (p.created_at ?? '').slice(0, 10)
const placeOf = (p) => (typeof p.place_name === 'string' ? p.place_name.trim() : '')

// Newest first; photos on the same day: the one added last first.
const newestFirst = (a, b) => {
  const byDay = dayOf(b).localeCompare(dayOf(a))
  return byDay !== 0 ? byDay : (b.created_at ?? '').localeCompare(a.created_at ?? '')
}

// Photos without a place come after any that have one; then compare with `by`.
const placedFirst = (by) => (a, b) => {
  const pa = placeOf(a)
  const pb = placeOf(b)
  if (pa && !pb) return -1
  if (!pa && pb) return 1
  return pa ? by(a, b) : newestFirst(a, b)
}
const byCity = (a, b) => placeOf(a).localeCompare(placeOf(b)) || newestFirst(a, b)
const byCountry = (a, b) => countryOf(placeOf(a)).localeCompare(countryOf(placeOf(b))) || byCity(a, b)
// Continents A-Z, then the countries the list does not know ('Other').
const byContinent = (a, b) => {
  const ca = continentOf(countryOf(placeOf(a)))
  const cb = continentOf(countryOf(placeOf(b)))
  if (ca && !cb) return -1
  if (!ca && cb) return 1
  return (ca ?? '').localeCompare(cb ?? '') || byCountry(a, b)
}

/** A sorted copy. An unknown sort id counts as 'newest'. Photos without a place come last when sorting by place, country or continent. */
export function sortPhotos(photos, sortId) {
  const list = [...photos]
  if (sortId === 'oldest') return list.sort((a, b) => -newestFirst(a, b))
  if (sortId === 'country') return list.sort(placedFirst(byCountry))
  if (sortId === 'continent') return list.sort(placedFirst(byContinent))
  if (sortId === 'place') {
    return list.sort((a, b) => {
      const pa = placeOf(a)
      const pb = placeOf(b)
      if (pa && !pb) return -1
      if (!pa && pb) return 1
      return pa.localeCompare(pb) || newestFirst(a, b)
    })
  }
  return list.sort(newestFirst)
}

// The heading a photo goes under: its continent or country when sorting by those, else its city.
function headingOf(p, sortId) {
  const place = placeOf(p)
  if (!place) return NO_PLACE
  if (sortId === 'country') return countryOf(place)
  if (sortId === 'continent') return continentOf(countryOf(place)) ?? OTHER_CONTINENT
  return place
}

/**
 * Photos sorted, then grouped: [{ key, label, photos }]. The headings are cities, or countries when
 * sorting by country, or continents when sorting by continent. Groups come in the order of their
 * first photo in the sort (so oldest first puts the city of the oldest photo first, place A-Z puts the
 * cities A-Z); photos without a place are the last group, left out when there are none.
 */
export function groupPhotosByPlace(photos, sortId) {
  const groups = new Map()
  for (const p of sortPhotos(photos, sortId)) {
    const label = headingOf(p, sortId)
    if (!groups.has(label)) groups.set(label, { key: label === NO_PLACE ? 'no-place' : `place:${label}`, label, photos: [] })
    groups.get(label).photos.push(p)
  }
  const list = [...groups.values()]
  return [...list.filter(g => g.label !== NO_PLACE), ...list.filter(g => g.label === NO_PLACE)]
}
