// Which line to show at the top of the Recipes page (idea-home-greetings): the welcomes first, then a random food fact
// or quote. None comes back until all have been shown. Pure; no I/O. The lines are in greetingLines.js.

// How many of the latest lines stay away when the list starts over.
export const RECENT = 20

// A short id for a line, so remembering what was shown takes little space. Changing a line's text makes it a new line.
export function lineId(text) {
  let hash = 5381
  for (const char of text) hash = ((hash * 33) ^ char.codePointAt(0)) >>> 0
  return hash.toString(36)
}

// What the device remembers, from its saved text. Anything unreadable counts as a first visit.
export function readGreetingState(raw) {
  try {
    const { visits, seen } = JSON.parse(raw)
    if (Number.isInteger(visits) && visits >= 0 && Array.isArray(seen)) {
      return { visits, seen: seen.filter(id => typeof id === 'string') }
    }
  } catch { /* not saved yet, or broken */ }
  return { visits: 0, seen: [] }
}

// The line for this visit, and what to remember for the next one. `seen` runs from oldest to latest.
export function nextGreeting({ visits, seen }, { welcomes, pool, random }) {
  if (visits < welcomes.length || pool.length === 0) {
    return { line: welcomes[visits] ?? welcomes[0], state: { visits: visits + 1, seen } }
  }
  const ids = new Set(pool.map(line => lineId(line.text)))
  let shown = seen.filter(id => ids.has(id))
  if (new Set(shown).size >= ids.size) shown = shown.slice(shown.length - Math.min(RECENT, ids.size - 1))
  const open = pool.filter(line => !shown.includes(lineId(line.text)))
  const line = open[Math.floor(random() * open.length)]
  return { line, state: { visits: visits + 1, seen: [...shown, lineId(line.text)] } }
}
