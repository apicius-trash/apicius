// Protein swaps (docs/adr/0010): turning a recipe vegetarian, adding meat to a vegetarian
// one, or half and half, from an option Gemini suggested (a public.recipe_swaps row).
// Each change in an option is either:
//   portion  the protein itself; in Half & half half the servings keep the original
//   shared   something that goes into the whole dish (stock, fish sauce, frying fat…);
//            it switches as soon as any serving is vegetarian, so going vegetarian it
//            applies in All and Half & half, going to meat only in All (the shared base
//            stays vegetarian so the vegetarian half really is)
// Amounts are for the recipe's own servings; scaling happens afterwards as usual.
// Pure: no I/O, never changes its inputs.

// Vegan swaps (docs/adr/0027): three diets in order of strictness, and the swap "families" a recipe needs.
// A family says what a saved option turns the recipe into: to_<diet> (everyone, or half and half with the
// original) or mixed_<a>_<b> (half <a>, half <b>, for the two diets that are not the recipe's own).
export const DIETS = ['meat', 'vegetarian', 'vegan']
const RANK = { meat: 0, vegetarian: 1, vegan: 2 }
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** The recipe's own diet: the stored one, else Vegetarian protein = vegetarian, any other protein = meat, else null. */
export function recipeDiet(recipe) {
  if (DIETS.includes(recipe?.diet)) return recipe.diet
  const protein = recipe?.protein_source
  if (!protein) return null
  return protein === 'Vegetarian' ? 'vegetarian' : 'meat'
}

/** The families of options a recipe of this diet needs: the two other diets, and their pair. */
export function swapFamiliesFor(diet) {
  if (!DIETS.includes(diet)) return []
  const [a, b] = DIETS.filter((d) => d !== diet)
  return [`to_${a}`, `to_${b}`, `mixed_${a}_${b}`]
}

/**
 * Everything the recipe page offers: { diet, choices } with Original, everyone on another diet, and every pair.
 * Each choice: { id, kind: original | everyone | pair, diets, family, mode, label }. A pair that holds the
 * recipe's own diet uses that diet's family in half and half; the pair of the two other diets uses its mixed
 * family. Null when the recipe's diet is unknown.
 */
export function swapChoicesFor(recipe) {
  const diet = recipeDiet(recipe)
  if (!diet) return null
  const choices = [{ id: 'original', kind: 'original', diets: [diet], family: null, mode: 'original', label: 'Original' }]
  for (const d of DIETS) {
    if (d !== diet) choices.push({ id: `all_${d}`, kind: 'everyone', diets: [d], family: `to_${d}`, mode: 'all', label: `All ${d}` })
  }
  for (let i = 0; i < DIETS.length; i++) {
    for (let j = i + 1; j < DIETS.length; j++) {
      const a = DIETS[i], b = DIETS[j]
      const family = a === diet ? `to_${b}` : b === diet ? `to_${a}` : `mixed_${a}_${b}`
      choices.push({ id: `half_${a}_${b}`, kind: 'pair', diets: [a, b], family, mode: 'half', label: `${capital(a)} + ${b}` })
    }
  }
  return { diet, choices }
}

/**
 * Whether a swap's "shared" changes (stock, sauces, frying fat… cooked into the whole dish) apply: the
 * strictest diet served decides. Everyone on the new diet: yes. Half and half: yes when the dish ends up
 * stricter than the recipe (a half-vegan dish uses vegetable stock for all), no when the stricter half is the
 * original (the vegetarian half of a vegan dish stays vegan). A pair of the two other diets: yes. Without the
 * recipe's diet, to_vegetarian is read as coming from meat and to_meat as coming from vegetarian.
 */
export function sharedApplies(direction, mode, diet) {
  if (mode !== 'all' && mode !== 'half') return false
  if (mode === 'all') return true
  if (typeof direction !== 'string') return false
  if (direction.startsWith('mixed_')) return true
  const target = direction.replace(/^to_/, '')
  const original = DIETS.includes(diet) ? diet : (target === 'vegetarian' ? 'meat' : 'vegetarian')
  return RANK[target] > RANK[original]
}

export const SWAP_MODES = {
  to_vegetarian: { original: 'Original', all: 'All vegetarian', half: 'Half & half' },
  to_meat: { original: 'Original', all: 'All with meat', half: 'Half & half' },
}

/** Which way a recipe can be swapped, or null when its protein is unknown. */
export function swapModesFor(recipe) {
  const protein = recipe?.protein_source
  if (!protein) return null
  return { direction: protein === 'Vegetarian' ? 'to_meat' : 'to_vegetarian', modes: ['original', 'all', 'half'] }
}

const norm = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const halve = (q) => (q == null ? null : q / 2)

/** → { ingredients, steps } for the recipe with this swap in this mode ('original' | 'all' | 'half'). */
export function applySwap({ ingredients, steps, swap, mode, diet }) {
  if (!swap || (mode !== 'all' && mode !== 'half')) return { ingredients, steps }

  // A pair of the two other diets (mixed_…) is always cooked half and half.
  const mixed = typeof swap.direction === 'string' && swap.direction.startsWith('mixed_')
  const half = mixed || mode === 'half'
  const sharedOn = sharedApplies(swap.direction, half ? 'half' : 'all', diet)
  const list = (ingredients ?? []).map((i) => ({ ...i }))
  let maxOrder = list.reduce((m, i) => Math.max(m, Number(i.display_order) || 0), 0)
  let added = 0

  for (const change of swap.changes ?? []) {
    const shared = change.kind === 'shared'
    if (shared && !sharedOn) continue
    // The original protein keeps half the servings, except in a pair, where it goes entirely.
    const keepHalf = half && !shared && !mixed
    // A new protein feeds half the servings when the dish is split.
    const splitAdds = half && !shared
    const targets = (change.replaces ?? []).map(norm).filter(Boolean)
    const matched = []
    list.forEach((item, index) => {
      if (targets.includes(norm(item.name)) || (item.canonical_name && targets.includes(norm(item.canonical_name)))) matched.push(index)
    })
    // A change for an ingredient this recipe doesn't have is ignored altogether.
    if (targets.length > 0 && matched.length === 0) continue

    let insertAt = list.length
    let order = maxOrder + 1
    if (matched.length > 0) {
      order = list[matched[0]].display_order
      if (keepHalf) {
        for (const index of matched) {
          const line = list[index]
          list[index] = {
            ...line,
            quantity: halve(line.quantity),
            ...(line.weight_g != null ? { weight_g: halve(line.weight_g) } : {}),
            swap: 'halved',
          }
        }
        insertAt = matched[matched.length - 1] + 1
      } else {
        for (const index of [...matched].reverse()) list.splice(index, 1)
        insertAt = matched[0]
      }
    } else {
      maxOrder = order
    }

    // A pair change can hold a second replacement (add_strict) for the stricter half.
    const adds = mixed && !shared ? [change.add, change.add_strict] : [change.add]
    for (const a of adds) {
      if (!a) continue
      list.splice(insertAt++, 0, {
        id: `swap:${added++}`,
        name: a.name,
        canonical_name: a.canonical_name ?? null,
        quantity: splitAdds ? halve(a.quantity ?? null) : (a.quantity ?? null),
        unit: a.unit ?? null,
        preparation: a.preparation ?? null,
        display_order: order,
        ...(a.weight_g != null ? { weight_g: splitAdds ? halve(a.weight_g) : a.weight_g } : {}),
        swap: 'added',
      })
    }
  }

  const pick = (...options) => options.find((s) => Array.isArray(s) && s.length > 0)
  const swappedSteps = half ? pick(swap.steps_half, swap.steps_all, steps) : pick(swap.steps_all, steps)
  return { ingredients: list, steps: swappedSteps ?? steps }
}

// Applies each pick's protein swap to its recipe's ingredients, for the
// shopping list and the AH preview. Picks without a swap, or whose swap is
// not loaded (yet), keep the original ingredients. Returns a new map.
export function swapIngredientsMap(selections, ingredientsMap, swapsById, dietsByRecipe) {
  const out = { ...ingredientsMap }
  for (const s of selections ?? []) {
    const swap = s?.swap_id ? swapsById?.[s.swap_id] : null
    if (!swap || !out[s.recipe_id]) continue
    out[s.recipe_id] = applySwap({ ingredients: out[s.recipe_id], steps: [], swap, mode: s.swap_mode, diet: dietsByRecipe?.[s.recipe_id] }).ingredients
  }
  return out
}

/** The icon shown while Gemini looks for swaps (7 Dec 2026): 'leaf' | 'drumstick' | 'split' | null. */
export function swapThinkingIcon(direction, mode) {
  if (mode !== 'all' && mode !== 'half') return null
  const from = direction === 'to_meat' ? 'leaf' : 'drumstick'
  if (mode === 'half') return { from, to: 'both' }
  return { from, to: direction === 'to_meat' ? 'drumstick' : 'leaf' }
}
