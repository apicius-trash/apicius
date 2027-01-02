// The folded "About tacos" line on a recipe (docs/adr/0039). Pure; tested in src/tests/dishHistoryLine.test.js. What is
// stored is checked by supabase/functions/_shared/dishHistory.ts.

const filled = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** { heading, text, title, url }, or null when the recipe has no complete history. */
export function dishHistoryOf(recipe) {
  const { dish, text, title, url } = recipe?.dish_history ?? {}
  if (!filled(dish) || !filled(text) || !filled(title)) return null
  if (!filled(url)?.startsWith('https://en.wikipedia.org/wiki/')) return null
  return { heading: `About ${filled(dish)}`, text: filled(text), title: filled(title), url: filled(url) }
}
