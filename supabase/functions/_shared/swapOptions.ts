// Protein swaps (docs/adr/0010): the Gemini prompt for swap options and the check of its
// reply. Pure, tested with Vitest (src/tests/swapOptions.test.js); used by suggest-swaps.

import { cleanText } from './recipeOutput.ts'
import { WEIGHT_RULES, cleanWeight } from './ingredientWeights.ts'

// deno-lint-ignore no-explicit-any
type Json = any

export interface SwapIngredient {
  name: string
  canonical_name: string | null
  quantity: number | null
  unit: string | null
  preparation: string | null
  weight_g: number | null
}
// add_strict (pair families only): what the stricter half gets, while `add` is for the other half.
export interface SwapChange { kind: 'portion' | 'shared'; replaces: string[]; add: SwapIngredient | null; add_strict?: SwapIngredient | null }
export type SwapFamily = 'to_vegetarian' | 'to_meat' | 'to_vegan' | 'mixed_vegetarian_vegan' | 'mixed_meat_vegan' | 'mixed_meat_vegetarian'
export interface SwapOption { title: string; summary: string | null; changes: SwapChange[]; steps_all: string[]; steps_half: string[] }

export interface SwapRecipe {
  name: string
  cuisine: string | null
  protein_source: string | null
  servings: number | null
  ingredients: { name: string; quantity: number | null; unit: string | null; preparation: string | null }[]
  steps: string[]
}

const line = (i: SwapRecipe['ingredients'][number]) =>
  [i.quantity != null ? String(i.quantity) : null, i.unit, i.name].filter(Boolean).join(' ') + (i.preparation ? `, ${i.preparation}` : '')

const RANK: Record<string, number> = { meat: 0, vegetarian: 1, vegan: 2 }
const DEFINITION: Record<string, string> = {
  vegetarian: 'VEGETARIAN (no meat, poultry, fish or seafood; eggs and dairy are fine)',
  vegan: 'VEGAN (no meat, poultry, fish or seafood, dairy, eggs, honey, gelatine or any other animal product)',
}

/**
 * The prompt for 3–4 swap options. family: what the options turn the recipe into (docs/adr/0027): to_<diet>
 * for everyone (and half and half with the original), or mixed_<a>_<b> for half <a> and half <b>.
 * avoid: titles already offered (for "Suggest other options"). diet: the recipe's own diet, when known.
 */
export function swapPrompt(recipe: SwapRecipe, family: SwapFamily, avoid: string[] = [], diet: string | null = null): string {
  const mixed = family.startsWith('mixed_')
  const pair = mixed ? family.slice('mixed_'.length).split('_') : []
  const target = mixed ? '' : family.replace('to_', '')
  const original = diet && diet in RANK ? diet : (target === 'vegetarian' ? 'meat' : 'vegetarian')
  // The strictest diet served decides what the whole dish uses.
  const strictest = mixed ? (RANK[pair[0]] > RANK[pair[1]] ? pair[0] : pair[1]) : (RANK[target] > RANK[original] ? target : original)
  // A pair of the two other diets always gets shared ingredients in the stricter of the two; otherwise only a
  // swap to a stricter diet changes them.
  const sharedChanges = mixed || RANK[strictest] > RANK[original]

  let goal: string
  if (mixed) goal = `serve it two ways at once: half the servings ${pair[0]} and half ${pair[1]}${pair.includes('vegan') ? `, where vegan means ${DEFINITION.vegan}` : ''}${pair.includes('vegetarian') ? `, where vegetarian means ${DEFINITION.vegetarian}` : ''}`
  else if (target === 'meat') goal = `add MEAT, POULTRY OR FISH to this ${original === 'vegan' ? 'vegan' : 'vegetarian'} recipe`
  else goal = `make it ${DEFINITION[target]}`

  const sharedBullet = `- "shared": anything that goes into the whole dish and so cannot be split between servings: stock, broth or bouillon, fish sauce, oyster sauce, Worcestershire sauce, anchovies in a sauce, gelatine, lard, bacon fat or other animal fat used for cooking${strictest === 'vegan' ? ', and butter, cream, milk, eggs or honey cooked into a sauce, dough or frying fat' : ''}.${sharedChanges ? ` Every non-${strictest} shared ingredient MUST get a shared change.` : ''}`
  const sharedRule = sharedChanges ? `shared ingredients are the ${strictest} version for everyone` : `shared ingredients stay ${original} for everyone`

  const portionAdd = mixed
    ? `"add" is what the ${pair[0]} half gets and "add_strict" what the ${pair[1]} half gets, each with the amount for the whole recipe's servings (the app halves them); the protein is replaced entirely, so give both when the dish has a protein`
    : '"add" is the new ingredient, or null to only remove'

  const stepsText = mixed
    ? `Also rewrite the steps in English, concise, in your own words, keeping any {{temp:…}} markers as they are:
- "steps_half": the whole recipe cooked both ways side by side, half the servings ${pair[0]} and half ${pair[1]}; ${sharedRule}. Say clearly which pan or portion each step is for.`
    : `Also rewrite the steps twice, in English, concise, in your own words, keeping step count and order where possible and keeping any {{temp:…}} markers as they are:
- "steps_all": the whole recipe with this option.
- "steps_half": half the servings keep the original protein and half get the new one, cooked side by side where needed; ${sharedRule}. Say clearly which pan or portion each step is for.`

  const example = mixed
    ? `{"options":[{"title":"short name, e.g. 'Halloumi and tofu instead of chicken' (max 60 characters)","summary":"one sentence on why it suits the dish (max 200 characters)","changes":[{"kind":"portion","replaces":["Chicken thighs"],"add":{"name":"Halloumi","canonical_name":"halloumi","quantity":400,"unit":"g","preparation":"sliced","weight_g":400},"add_strict":{"name":"Firm tofu","canonical_name":"tofu","quantity":300,"unit":"g","preparation":"cubed","weight_g":300}}],"steps_half":["..."]}]}`
    : `{"options":[{"title":"short name, e.g. 'Halloumi instead of chicken' (max 60 characters)","summary":"one sentence on why it suits the dish (max 200 characters)","changes":[{"kind":"portion","replaces":["Chicken thighs"],"add":{"name":"Halloumi","canonical_name":"halloumi","quantity":400,"unit":"g","preparation":"sliced","weight_g":400}}],"steps_all":["..."],"steps_half":["..."]}]}`

  return `You are a cook helping a household ${goal}, in a way that suits this dish and its cuisine.
${diet ? `The recipe is currently ${diet}.\n` : ''}
RECIPE: ${recipe.name}${recipe.cuisine ? ` (${recipe.cuisine})` : ''}, serves ${recipe.servings ?? 'unknown'}
INGREDIENTS (exact names in quotes):
${recipe.ingredients.map((i) => `- "${i.name}": ${line(i)}`).join('\n')}
STEPS:
${recipe.steps.map((s, n) => `${n + 1}. ${s}`).join('\n')}

Suggest 3 or 4 DIFFERENT options (different proteins or approaches), the best fit first.${avoid.length ? `\nDo not repeat these options: ${avoid.join('; ')}.` : ''}
Each option changes only what it must. Every change has a kind:
- "portion": the protein itself (e.g. chicken thighs → halloumi). Amounts for the whole recipe.
${sharedBullet}
"replaces" lists the exact ingredient names (as quoted above) that the change replaces; [] adds something new. ${portionAdd}.

Every added ingredient also gets "weight_g", the estimated weight in grams of its whole amount. ${WEIGHT_RULES}

${stepsText}

Reply only with JSON:
${example}`
}

// Gemini's words, shown to everyone: cleaned like recipe text (docs/adr/0016), then cut to size.
const str = (v: unknown, max: number): string | null => {
  const t = cleanText(v)
  return t ? t.slice(0, max).trim() : null
}
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}
const steps = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((s) => str(s, 600)).filter((s): s is string => !!s).slice(0, 30) : []

const cleanAdd = (raw: Json): SwapIngredient | null => {
  const name = str(raw?.name, 120)
  return name
    ? {
        name,
        canonical_name: str(raw.canonical_name, 120),
        quantity: num(raw.quantity),
        unit: str(raw.unit, 30),
        preparation: str(raw.preparation, 120),
        weight_g: cleanWeight(raw.weight_g),
      }
    : null
}

/**
 * Checks Gemini's reply and keeps only usable options (at most 4): a title, at least one
 * change, replaced names that exist in the recipe (others dropped), and an added ingredient
 * with a name (its weight estimate checked like a parsed recipe's). For a pair family
 * (mixed_…) a portion change may also carry add_strict. Returns [] when nothing is usable.
 */
export function checkSwapOptions(reply: Json, ingredientNames: string[], family: string | null = null): SwapOption[] {
  const mixed = typeof family === 'string' && family.startsWith('mixed_')
  const known = new Map(ingredientNames.map((n) => [n.trim().toLowerCase(), n]))
  const options: SwapOption[] = []
  for (const o of Array.isArray(reply?.options) ? reply.options : []) {
    const title = str(o?.title, 80)
    if (!title) continue
    const changes: SwapChange[] = []
    for (const c of Array.isArray(o?.changes) ? o.changes : []) {
      const kind = c?.kind === 'shared' ? 'shared' : c?.kind === 'portion' ? 'portion' : null
      if (!kind) continue
      const asked = Array.isArray(c?.replaces) ? c.replaces : []
      const replaces = asked.map((r: unknown) => known.get(String(r ?? '').trim().toLowerCase())).filter((r: string | undefined): r is string => !!r)
      if (asked.length > 0 && replaces.length === 0) continue // names an ingredient the recipe doesn't have
      const add = cleanAdd(c?.add)
      const addStrict = mixed && kind === 'portion' ? cleanAdd(c?.add_strict) : null
      if (!add && !addStrict && replaces.length === 0) continue
      changes.push({ kind, replaces, add, ...(mixed && kind === 'portion' ? { add_strict: addStrict } : {}) })
    }
    if (changes.length === 0) continue
    options.push({ title, summary: str(o?.summary, 300), changes, steps_all: steps(o?.steps_all), steps_half: steps(o?.steps_half) })
    if (options.length === 4) break
  }
  return options
}
