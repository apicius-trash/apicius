// A recipe's original name (its title in the source's own language, shown in brackets under the English name): the rules
// Gemini gets, for new recipes (parse-recipe) and for the one-off backfill of older ones (backfill-original-names).
// Pure, no I/O; tested in src/tests/originalNames.test.js.

import { RECIPE_LIMITS, cleanOriginalName, cleanText, titleKey } from './recipeOutput.ts'

/** Recipes per call of the backfill: each one's file or page is read, so only a few. */
export const ORIGINAL_NAME_BATCH = 3

export const RECIPE_NAME_RULES = `RECIPE NAMES: "name" is always what an English speaker would call the dish; "original_name" is only the name in the other language, never translated, without brackets and without any English words that explain it.
- The title gives both, in brackets, after a dash or on two lines: put the English one in "name" and the other one in "original_name". "Seco de pollo {Ecuadorian chicken stew}" → name: "Ecuadorian Chicken Stew", original_name: "Seco de pollo". Use the English words the title gives, even when they come second.
- The title is only in another language: put a plain English name in "name" and the title as printed in "original_name". "Gehaktballen met jus" → name: "Meatballs with Gravy", original_name: "Gehaktballen met jus".
- Dishes English speakers know by their own name keep it (tacos, risotto, pad thai, bibimbap): "Risotto ai funghi" → name: "Mushroom Risotto", original_name: "Risotto ai funghi".
- "title_in_dish_language" is about the dish, not about who wrote the recipe. true: the dish comes from a place where the title's language is spoken, like the Dutch "Stamppot boerenkool" or the Ecuadorian "Seco de pollo". false: the recipe was only written or translated in that language. A Dutch card "Kip tikka masala met rijst" (an Indian dish) or "Romige pasta met spinazie" (an everyday dish from nowhere in particular) is false. When you are not sure the dish belongs to that language, answer false.
- The title is only in English: original_name is null. Never translate a title into another language or make one up.`

/** What is asked about one older recipe; its PDF, page text or photos go with it. */
export function originalNamePrompt(): string {
  return `The document holds one recipe. Read only its title. Return a JSON object with exactly these fields:
{
  "name": "the recipe's title in English, title case",
  "original_name": "the recipe's name in its own language and script, when the document prints one that is not English, null otherwise",
  "title_in_dish_language": true or false — whether that printed title is in the language of the place the dish itself comes from; null when there is no such title
}

${RECIPE_NAME_RULES}

Return only valid JSON. No markdown fences, no explanation.`
}

/**
 * What Gemini's answer changes on the recipe: always original_name (null when there is none), and the name only when
 * the recipe carries the foreign one and nobody edited it. A title that is only the language the recipe was written in,
 * not the dish's own (a Dutch card for an Indian dish), is never kept. Null when the answer is not usable.
 */
export function originalNameUpdate(
  recipe: { name: string | null; edited_at: string | null }, reply: unknown,
): { original_name: string | null; name?: string } | null {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return null
  const raw = reply as Record<string, unknown>
  const english = cleanText(typeof raw.name === 'string' ? raw.name.replace(/\*/g, '') : null)
  if (!english || english.length > RECIPE_LIMITS.name) return null
  const original = cleanOriginalName(raw.original_name, english)
  if (!original) return { original_name: null }
  const kept = raw.title_in_dish_language === false ? null : original
  if (titleKey(recipe.name ?? '') !== titleKey(original)) return { original_name: kept }
  return recipe.edited_at ? { original_name: null } : { name: english, original_name: kept }
}
