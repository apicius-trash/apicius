// Dish ideas on the Recipes tab (docs/adr/0038): the request for the suggest-dishes function, the sources used
// most in Apicius, the web-search link for a dish on one source, and the messages. Pure: no I/O; tested in
// src/tests/dishIdeasClient.test.js. The function and the cleaning of Gemini's list are in
// supabase/functions/_shared/dishIdeas.ts.

export const MAX_SOURCES = 5
const MAX_INGREDIENTS = 60

// A recipe's source name that is also a website (PDFs from HelloFresh have a name and no link).
const KNOWN_HOSTS = { hellofresh: 'hellofresh.com', 'hello fresh': 'hellofresh.com' }

// What the person can choose before asking. null is Any. The values are the ones the function accepts.
export const CUISINE_OPTIONS = [
  { value: null, label: 'Any' },
  { value: 'italian', label: 'Italian' },
  { value: 'mexican', label: 'Mexican' },
  { value: 'asian', label: 'Asian' },
  { value: 'indian', label: 'Indian' },
  { value: 'mediterranean', label: 'Mediterranean' },
  { value: 'american', label: 'American' },
]
export const TIME_OPTIONS = [
  { value: null, label: 'Any time' },
  { value: 20, label: '20 min' },
  { value: 40, label: '40 min' },
  { value: 60, label: '1 hour' },
]
export const DIET_OPTIONS = [
  { value: null, label: 'Any' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
]

const isOption = (options, value) => value != null && options.some(o => o.value === value)

/** The body for suggest-dishes: the chips with the protein and use-up choices, and the cuisine, time limit and diet when chosen. */
export function dishRequest(chips, { proteins = [], useUp = [], cuisine = null, maxMinutes = null, diet = null } = {}) {
  const request = { ingredients: (chips ?? []).slice(0, MAX_INGREDIENTS), proteins, useUp }
  if (isOption(CUISINE_OPTIONS, cuisine)) request.cuisine = cuisine
  if (isOption(TIME_OPTIONS, maxMinutes)) request.maxMinutes = maxMinutes
  if (isOption(DIET_OPTIONS, diet)) request.diet = diet
  return request
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase() || null
  } catch {
    return null
  }
}

/**
 * The sources used most among the recipes given ({ source_name, source_url }): counted by website (www ignored),
 * else by source name. → [{ label, host, count }], most used first, ties by label, at most `limit`.
 * host is null for a source name with no known website.
 */
export function topSources(rows, limit = MAX_SOURCES) {
  const counts = new Map()
  for (const row of rows ?? []) {
    const host = hostOf(row?.source_url)
    const name = typeof row?.source_name === 'string' ? row.source_name.trim() : ''
    let key, label, sourceHost
    if (host) { key = `h:${host}`; label = host; sourceHost = host }
    else if (name) {
      const known = KNOWN_HOSTS[name.toLowerCase()] ?? null
      key = known ? `h:${known}` : `n:${name.toLowerCase()}`; label = name; sourceHost = known
    } else continue
    const entry = counts.get(key)
    if (entry) entry.count += 1
    else counts.set(key, { label, host: sourceHost, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

/**
 * A web search for the dish on that website only (or for the source's name when it has no website), with the chosen
 * cuisine, diet and time limit ({ cuisine, diet, maxMinutes }) in the words.
 */
export function sourceSearchUrl(dish, source, { cuisine = null, diet = null, maxMinutes = null } = {}) {
  const words = [dish, 'recipe']
  if (isOption(CUISINE_OPTIONS, cuisine)) words.push(cuisine)
  if (isOption(DIET_OPTIONS, diet)) words.push(diet)
  if (isOption(TIME_OPTIONS, maxMinutes)) words.push(`under ${maxMinutes} minutes`)
  const query = source?.host ? `${words.join(' ')} site:${source.host}` : `${words.join(' ')} "${source?.label ?? ''}"`
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`
}

const MESSAGES = {
  daily_limit: 'You have asked for dish ideas many times today. Try again tomorrow.',
  bad_request: 'Add some ingredients first, then ask for dish ideas.',
  unreadable: 'No dish ideas for that. Try different ingredients.',
}

/** A plain message for an answer of the suggest-dishes function ('daily_limit', …). */
export function dishErrorMessage(code) {
  return MESSAGES[code] ?? 'Something went wrong. Try again.'
}
