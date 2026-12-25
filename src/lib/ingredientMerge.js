// Scales and merges ingredients from the recipes selected for the shopping list.
//
// Lines are merged when they are the same ingredient in compatible units, even
// if recipes write them differently. Real examples this handles:
//   "Olive Oil 1 TBSP" + "Olive oil 6 tsp" + "Olive Oil 3 T"   → Olive Oil 6 tbsp
//   "Sweet Potato 1"   + "Sweet Potatoes 2"                     → Sweet Potato 3
//   "Vegetable Stock Concentrate 1" + "Veggie Stock Concentrate 0.5" → 1.5
//
// Name matching ignores case and extra spaces, reads a plural last word as
// singular, and maps a few known synonyms ("cilantro" / "fresh coriander", "cashewnotes" /
// "cashew nuts", "boneless skinless chicken breast" / "chicken breast"). It deliberately does NOT use
// canonical_name: parse-recipe strips adjectives for search ("chicken breast"
// and "chicken thighs" both become "chicken"), and those must stay separate.
//
// Units: measurements (tbsp, tsp, cup, g, kg, oz…) of the same kind are added
// in base units and shown in the first recipe's unit. When the viewer's unit
// preferences are passed and that unit is in the other system (e.g. tbsp for a
// metric user), the line is converted the same way the recipe view converts
// (90 mL, not 6 tbsp). Volume and weight are never combined. Anything else is a count; "unit", "piece", "whole" and a
// blank unit are the same count, and plural count units read as singular.

import { normalizeUnit, bestUnitInSystem } from './units'
import { measureText } from './fractions'

// Words that mean the same thing in ingredient names. Extend as new pairs show up.
const WORD_SYNONYMS = { veggie: 'vegetable', veggies: 'vegetables', cilantro: 'coriander' }

// Spellings of one ingredient, written as one or more words (1 Dec 2026: "cashewnotes" is
// Gemini half-translating the Dutch "cashewnoten").
const PHRASE_SYNONYMS = [
  [/\bcashew\s?nuts?\b|\bcashewnot(?:es|en)\b|\bcashews?\b/g, 'cashew'],
  // 7 Dec 2026 (Chris's shopping list): words that don't change what is bought.
  [/\b(?:low|reduced) (?:sodium|salt)\b/g, ''],                       // low-sodium vegetable broth
  [/\bflat leaf\b/g, ''],                                             // fresh flat-leaf parsley
  [/\bwith [a-z ]*?(?:spices?|seasonings?|herbs)\b.*$/g, ''],         // chicken breast with Mediterranean spices
  // The sauce from a can of chipotles in adobo
  [/^(?:chipotle peppers? in )?adobo(?: sauce)?$|^chipotle peppers? in adobo(?: sauce)?$/g, 'chipotle pepper in adobo'],
]

// Words that don't change what is bought: "boneless skinless chicken breast" is chicken breast.
const IGNORED_WORDS = new Set(['boneless', 'skinless'])

// Herbs, for which "fresh" doesn't change what is bought ("fresh pasta" is not pasta, though).
// Dried and ground forms keep their own word, so they stay separate. Not ginger: plain
// "ginger" in a recipe is often the ground spice, so it stays apart from fresh ginger.
const HERBS = new Set(['coriander', 'parsley', 'basil', 'mint', 'dill', 'thyme', 'rosemary', 'chive', 'oregano', 'sage', 'tarragon'])

// Unit words that just mean "this many".
const PLAIN_COUNT_UNITS = new Set(['', 'unit', 'units', 'piece', 'pieces', 'pc', 'pcs', 'whole', 'each'])

// Display labels for canonical units that are not written in lowercase.
const UNIT_LABELS = { ml: 'mL', l: 'L' }

// Units that belong to the metric system; everything else measured is US.
const METRIC_UNITS = new Set(['ml', 'l', 'g', 'kg'])

// Simple English plural → singular, for matching only (display keeps the recipe's wording).
function singular(word) {
  if (word.length <= 3 || /(ss|us|is)$/.test(word)) return word   // grass, couscous, asparagus, hummus
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`         // berries → berry
  if (/(ch|sh|x|z)es$/.test(word)) return word.slice(0, -2)        // radishes → radish, bunches → bunch
  if (word.endsWith('oes')) return word.slice(0, -2)               // potatoes → potato
  if (word.endsWith('s')) return word.slice(0, -1)                 // beans → bean, cloves → clove
  return word
}

const cleanName = (name) => (name ?? '').trim().replace(/\s+/g, ' ')

function nameKey(name) {
  let text = cleanName(name).toLowerCase().replace(/[,-]/g, ' ').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim()
  for (const [pattern, replacement] of PHRASE_SYNONYMS) text = text.replace(pattern, replacement)
  let words = text.split(' ').filter(w => w && !IGNORED_WORDS.has(w)).map(w => WORD_SYNONYMS[w] ?? w)
  if (words.length) words[words.length - 1] = singular(words[words.length - 1])
  if (words.length > 1 && HERBS.has(words[words.length - 1])) words = words.filter(w => w !== 'fresh')
  return words.join(' ')
}

// A name's wording, ignoring case, punctuation, a plural last word and synonyms: two names
// with the same wording are the same spelling ("Sweet Potato" / "sweet potatoes").
function wording(name) {
  const words = cleanName(name).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
    .map(w => WORD_SYNONYMS[w] ?? w)
  if (words.length) words[words.length - 1] = singular(words[words.length - 1])
  return words.join(' ')
}

/**
 * The name part of a merged line's key: the same for every spelling the shopping
 * list merges ("Olive Oil", "olive oils"), different for different cuts and kinds
 * ("chicken breast" / "chicken thighs"). A household's ingredient mappings are
 * stored under it (household_ingredient_mappings.ingredient_key).
 */
export function ingredientKey(name) {
  return nameKey(name)
}

function preferredSystem(type, prefs) {
  if (!prefs) return null
  return (type === 'volume' ? prefs.volume_unit : prefs.mass_unit) ?? null
}

// Re-expresses a measured line in the viewer's preferred system when its unit is
// from the other one. Mutates the group built in mergeIngredients().
function convertToPreferred(group, prefs) {
  const preferred = preferredSystem(group.type, prefs)
  if (!preferred || preferred === group.system) return

  const known = group.contributions.map(c => c.scaledQty).filter(q => q != null)
  const total = group.computedQty ?? (known.length ? Math.max(...known) : 1)
  const target = bestUnitInSystem(total * group.toBase, group.type, preferred)
  if (!target) return

  const factor = group.toBase / target.toBase
  const convert = (qty) => (qty == null ? null : qty * factor)
  group.unit = target.label
  group.computedQty = convert(group.computedQty)
  for (const c of group.contributions) {
    c.scaledQty = convert(c.scaledQty)
    c.baseQty = convert(c.baseQty)
  }
}

// How an ingredient's unit groups: a measurement type, or a named count.
function readUnit(rawUnit, prefs) {
  const measured = normalizeUnit(rawUnit)
  if (measured) {
    // With preferences, the key includes the preferred system: saved ticks and
    // adjusted quantities are stored in the line's unit, so switching systems
    // must not let an old "3 tbsp" adjustment be read as 3 mL.
    const preferred = preferredSystem(measured.type, prefs)
    return {
      key: preferred ? `${measured.type}:${preferred}` : measured.type,
      label: UNIT_LABELS[measured.unit] ?? measured.unit,
      toBase: measured.toBase,
      type: measured.type,
      system: METRIC_UNITS.has(measured.unit) ? 'metric' : 'us',
    }
  }

  const word = (rawUnit ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (PLAIN_COUNT_UNITS.has(word)) return { key: 'count:', label: null, toBase: 1 }
  const countUnit = singular(word)
  return { key: `count:${countUnit}`, label: countUnit, toBase: 1 }
}

// Salt and pepper are pantry lines without amounts: "pepper and salt" is both (7 Dec 2026).
const PANTRY = { salt: ['salt'], 'black pepper': ['black pepper'], 'ground black pepper': ['black pepper'] }
for (const both of ['salt and pepper', 'pepper and salt', 'salt and black pepper', 'black pepper and salt']) PANTRY[both] = ['salt', 'black pepper']

// Citrus zest is bought as whole fruit: about 2 tsp (10 mL) of zest per lime or lemon.
const ZEST_ML_PER_FRUIT = 10
function zestFruit(key) {
  const m = key.match(/^(lime|lemon|orange) zest$/) ?? key.match(/^zest of (?:a |an |\d+ )?(lime|lemon|orange)$/)
  return m ? m[1] : null
}

// Fresh herbs measured by volume are bought by weight: 1 cup chopped ≈ 30 g (240 mL).
const HERB_G_PER_ML = 30 / 240
function isFreshHerb(key) {
  const words = key.split(' ')
  return HERBS.has(words[words.length - 1]) && !words.includes('dried') && !words.includes('ground')
}

// Things counted in pieces that are bought by weight (7 Dec 2026): grams per piece.
const PIECE_GRAMS = { 'chicken breast': 225 }

// One recipe ingredient as the shopping list counts it: salt and pepper without amounts,
// zest as fruit (flagged, see mergeIngredients), fresh herbs by volume as grams.
function asBought(ing) {
  const key = nameKey(ing.name)
  if (PANTRY[key]) return PANTRY[key].map(name => ({ ...ing, name, quantity: null, unit: null }))

  const fruit = zestFruit(key)
  if (fruit) {
    const measured = normalizeUnit(ing.unit)
    const fruits = ing.quantity == null ? null
      : measured?.type === 'volume' ? (ing.quantity * measured.toBase) / ZEST_ML_PER_FRUIT
      : measured ? null
      : ing.quantity
    return [{ ...ing, name: fruit, quantity: fruits, unit: null, preparation: null, zest: true }]
  }

  if (PIECE_GRAMS[key] && ing.quantity != null && !normalizeUnit(ing.unit)
      && PLAIN_COUNT_UNITS.has((ing.unit ?? '').trim().toLowerCase())) {
    return [{ ...ing, quantity: ing.quantity * PIECE_GRAMS[key], unit: 'g' }]
  }

  if (isFreshHerb(key) && ing.quantity != null) {
    const measured = normalizeUnit(ing.unit)
    if (measured?.type === 'volume') return [{ ...ing, quantity: ing.quantity * measured.toBase * HERB_G_PER_ML, unit: 'g' }]
  }
  return [ing]
}

/**
 * Scales and merges ingredients from multiple recipe selections.
 *
 * @param {Array<{recipe_id: string, servings: number}>} recipeSelections
 * @param {Object<string, Array>} ingredientsMap  — { recipe_id: [ingredient rows] }
 * @param {Object<string, Object>} recipesMap     — { recipe_id: { id, name, servings } }
 * @param {Object} [prefs]                        — viewer's unit preferences ({ volume_unit, mass_unit }: 'us' | 'metric')
 * @returns {Array} merged line items sorted alphabetically by name. Each item's
 *   computedQty and every contribution's scaledQty / baseQty are in item.unit.
 */
export function mergeIngredients(recipeSelections, ingredientsMap, recipesMap, prefs = null) {
  const groups = new Map()

  for (const { recipe_id, servings: selectedServings } of recipeSelections) {
    const ingredients = ingredientsMap[recipe_id] ?? []
    const recipe = recipesMap[recipe_id]
    const baseServings = recipe?.servings ?? 1
    const scaleFactor = baseServings > 0 ? selectedServings / baseServings : 1

    for (const ing of ingredients.flatMap(asBought)) {
      const unit = readUnit(ing.unit, prefs)
      const key = `${nameKey(ing.name)}|${unit.key}`

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name: cleanName(ing.name),
          unit: unit.label,
          preparation: ing.preparation ?? null,
          computedQty: 0,
          contributions: [],
          toBase: unit.toBase,   // the group's unit, for converting later contributions
          type: unit.type ?? null,
          system: unit.system ?? null,
          spellings: new Set(),
          plainQty: 0,   // zest and juice share fruit: the line needs the larger of the two
          zestQty: null,
        })
      }
      const group = groups.get(key)
      group.spellings.add(wording(ing.name))

      // Express this recipe's amount in the group's unit (e.g. 6 tsp → 2 tbsp).
      const toGroupUnit = (qty) => (qty == null ? null : (qty * unit.toBase) / group.toBase)
      const baseQty = toGroupUnit(ing.quantity)
      const scaledQty = baseQty == null ? null : baseQty * scaleFactor

      if (ing.zest) {
        group.zestQty = scaledQty != null && group.zestQty !== undefined ? (group.zestQty ?? 0) + scaledQty : undefined
      } else {
        group.plainQty = scaledQty != null && group.plainQty != null ? group.plainQty + scaledQty : null
      }
      group.computedQty = scaledQty != null && group.computedQty != null ? group.computedQty + scaledQty : null

      group.contributions.push({
        recipeId: recipe_id,
        recipeName: recipe?.name ?? recipe_id,
        scaledQty,
        baseQty,
        scaleFactor,
        selectedServings,
        baseServings,
      })
    }
  }

  return Array.from(groups.values())
    .map(group => {
      if (group.zestQty !== null) {
        // Zest needs whole fruit (rounded up); juice and zest can come from the same fruit.
        const zest = group.zestQty === undefined ? null : Math.ceil(group.zestQty - 1e-9)
        group.computedQty = zest == null || group.plainQty == null ? null : Math.max(group.plainQty, zest)
      }
      if (group.type) convertToPreferred(group, prefs)
      // Several spellings on one line ("boneless, skinless chicken breast", "chicken breast with
      // … spices"): show the plain name they share (7 Dec 2026).
      if (group.spellings.size > 1) group.name = nameKey(group.name)
      const { toBase, type, system, plainQty, zestQty, spellings, ...item } = group
      return item
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
}

const formatQty = (qty) => parseFloat(qty.toFixed(2))
const amountOf = (qty, unit) => measureText(qty, unit, String(formatQty(qty)))

/**
 * One shopping-list line per ingredient (7 Dec 2026): merged items with the same name but
 * amounts that can't be added (weight and pieces: "0.5 lb" + "2") are shown together.
 * → [{ key, name, items, amountText }] in first-seen order; amountText is null without amounts.
 */
export function groupSameIngredient(items) {
  const groups = new Map()
  for (const item of items ?? []) {
    const key = nameKey(item.name)
    if (!groups.has(key)) groups.set(key, { key, name: item.name, items: [] })
    groups.get(key).items.push(item)
  }
  return [...groups.values()].map(g => {
    // Several spellings ("boneless, skinless chicken breast", "chicken breast with … spices"):
    // show the plain ingredient name they share.
    if (new Set(g.items.map(i => i.name.toLowerCase())).size > 1) g = { ...g, name: g.key }
    const amounts = g.items.filter(i => i.computedQty != null).map(i => amountOf(i.computedQty, i.unit))
    return { ...g, amountText: amounts.length ? amounts.join(' + ') : null }
  })
}

/** A name as the shopping list shows it (7 Dec 2026): no stray or doubled commas, single spaces. */
export function shoppingName(name) {
  return cleanName(name).replace(/\s*,(\s*,)+/g, ',').replace(/\s+,/g, ',').replace(/[,\s]+$/, '').replace(/^[,\s]+/, '')
}
