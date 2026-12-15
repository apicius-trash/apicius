// Recipe editing (ADR 0015): the name, the ingredients and their amounts, and the times.
// Pure: checks and tidies the edit form before save_recipe_edit(), which checks it again.

import { isPlainText, tidyTyped } from '../../supabase/functions/_shared/recipeOutput.ts'

export const EDIT_LIMITS = { name: 200, ingredients: 100, ingredientName: 120, unit: 20, preparation: 120, minutes: 1440, quantity: 100000 }

const FRACTIONS = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 }

/** "2", "1.5", "1,5", "1/2", "1 1/2", "½" → a number; "" → null; anything else → NaN. */
export function parseQuantity(raw) {
  const text = typeof raw === 'number' ? String(raw) : (raw ?? '').toString().trim()
  if (!text) return null
  if (FRACTIONS[text] != null) return FRACTIONS[text]
  const t = text.replace(',', '.')
  let m = t.match(/^(\d+(?:\.\d+)?)$/)
  if (m) return Number(m[1])
  m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/)
  if (m && Number(m[3]) > 0) return (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3])
  return NaN
}

// Pasted text keeps what people can see; invisible characters are dropped silently (ADR 0016).
const clean = (s) => tidyTyped(s)

function minutes(raw) {
  const t = clean(raw)
  if (!t) return { value: null }
  if (!/^\d+$/.test(t) || Number(t) > EDIT_LIMITS.minutes) return { error: `Use whole minutes, 0 to ${EDIT_LIMITS.minutes}.` }
  return { value: Number(t) }
}

/**
 * The edit form { name, prep, cook, ingredients: [{ id?, name, quantity, unit, preparation }] }
 * (all text from the boxes) → { ok, value, errors }. Empty ingredient rows are dropped.
 * errors: { name?, prep?, cook?, ingredients?, rows?: { [index]: message } } (index into the form's rows).
 */
export function checkRecipeEdit(form) {
  const errors = {}
  const name = clean(form?.name)
  if (!name) errors.name = 'Give the recipe a name.'
  else if (name.length > EDIT_LIMITS.name) errors.name = `Keep the name under ${EDIT_LIMITS.name} characters.`
  // Typed text follows the same rule as Gemini's (ADR 0016); the database checks it too.
  else if (!isPlainText(name)) errors.name = 'Remove links and code from the name.'
  const prep = minutes(form?.prep)
  const cook = minutes(form?.cook)
  if (prep.error) errors.prep = prep.error
  if (cook.error) errors.cook = cook.error

  const rows = {}
  const ingredients = []
  ;(form?.ingredients ?? []).forEach((row, i) => {
    const n = clean(row?.name), u = clean(row?.unit), p = clean(row?.preparation)
    const qText = clean(row?.quantity)
    if (!n && !u && !p && !qText) return // empty row
    const q = parseQuantity(qText)
    if (!n) rows[i] = 'Give this ingredient a name.'
    else if (n.length > EDIT_LIMITS.ingredientName) rows[i] = `Keep the name under ${EDIT_LIMITS.ingredientName} characters.`
    else if (![n, u, p].every(isPlainText)) rows[i] = 'Remove links and code from this ingredient.'
    else if (Number.isNaN(q) || (q != null && q > EDIT_LIMITS.quantity)) rows[i] = 'Write the amount as a number, like 2, 1.5 or 1/2 — or leave it empty.'
    else if (u.length > EDIT_LIMITS.unit) rows[i] = `Keep the unit under ${EDIT_LIMITS.unit} characters.`
    else if (p.length > EDIT_LIMITS.preparation) rows[i] = `Keep the note under ${EDIT_LIMITS.preparation} characters.`
    ingredients.push({ id: row?.id ?? null, name: n, quantity: Number.isNaN(q) ? null : q, unit: u || null, preparation: p || null })
  })
  if (Object.keys(rows).length) errors.rows = rows
  if (ingredients.length === 0) errors.ingredients = 'Add at least one ingredient.'
  else if (ingredients.length > EDIT_LIMITS.ingredients) errors.ingredients = `At most ${EDIT_LIMITS.ingredients} ingredients.`

  const ok = Object.keys(errors).length === 0
  return {
    ok,
    errors,
    value: ok ? { name, prep_time_minutes: prep.value, cook_time_minutes: cook.value, ingredients } : null,
  }
}

/** The search name for a new or renamed ingredient: lower case, letters and digits, single spaces. */
export function canonicalGuess(name) {
  return clean(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

const sameIngredient = (a, b) =>
  a.name === b.name && (a.quantity ?? null) === (b.quantity ?? null) && (a.unit ?? null) === (b.unit ?? null)
  && (a.preparation ?? null) === (b.preparation ?? null)

/** Whether the ingredient list changed (then nutrition is re-estimated, ADR 0015 point 7). */
export function ingredientsChanged(before, after) {
  if ((before ?? []).length !== (after ?? []).length) return true
  return before.some((b, i) => b.id !== after[i].id || !sameIngredient(b, after[i]))
}

/** The edit form's starting values from a recipe row and its ingredients (in display order). */
export function editFormFrom(recipe, ingredients) {
  const text = (v) => (v == null ? '' : String(v))
  return {
    name: recipe?.name ?? '',
    prep: text(recipe?.prep_time_minutes),
    cook: text(recipe?.cook_time_minutes),
    ingredients: (ingredients ?? []).map(i => ({
      id: i.id, name: i.name ?? '', quantity: text(i.quantity), unit: i.unit ?? '', preparation: i.preparation ?? '',
    })),
  }
}

/** How an edit can be saved (ADR 0015): the uploader replaces or copies; everyone else copies. */
export function saveModes(recipe, userId) {
  return userId && recipe?.uploaded_by === userId ? ['replace', 'copy'] : ['copy']
}

/** The line under a copy's title; null for a recipe that is not a copy. */
export function copyLabel(recipe, original, userId) {
  if (!recipe?.is_copy) return null
  const mine = userId && recipe.uploaded_by === userId
  if (!original) return mine ? 'Your edited copy (the original was deleted)' : 'An edited copy (the original was deleted)'
  return `${mine ? 'Your edited copy' : 'An edited copy'} of ${original.name || 'a recipe'}`
}

/**
 * A copy has no files of its own (ADR 0015 point 5): show the original's PDF, cover, page photos
 * and page images. files_recipe_id says whose step images to show.
 */
export function withOriginalFiles(recipe, original) {
  if (!recipe?.is_copy || !original) return { ...recipe, files_recipe_id: recipe?.id }
  return {
    ...recipe,
    storage_path: original.storage_path ?? null,
    cover_path: original.cover_path ?? null,
    page_photos: original.page_photos ?? [],
    page_images: original.page_images ?? [],
    files_recipe_id: original.id,
  }
}

/**
 * Admin Reparse of an edited recipe (ADR 0015 point 8): replaces the edits, so warn first.
 * A copy has no source of its own and is never reparsed. → { allowed, warning }.
 */
export function reparseCheck(recipe, editorName) {
  if (recipe?.is_copy) return { allowed: false, warning: null }
  if (!recipe?.edited_at) return { allowed: true, warning: null }
  const day = new Date(recipe.edited_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' })
  return {
    allowed: true,
    warning: `This recipe was edited by ${editorName || 'someone'} on ${day}. Reparse reads the original again and replaces those edits.`,
  }
}

const unitKey = (u) => (u == null || u === '' ? null : u)

/**
 * Weights after an edit (ADR 0026 point 10). `edited` is the checked ingredient list (with ids of the lines
 * that existed); `before` is the list as it was, with weight_g. A line keeps its weight when its name and unit
 * are unchanged: as is when the amount is the same, scaled by the same ratio when only the amount changed.
 * A renamed line, a changed unit, a new line, or a line with no amount before or after gets no weight (null),
 * because the old estimate no longer fits.
 */
export function keepWeights(edited, before) {
  const old = new Map((before ?? []).filter(b => b?.id != null).map(b => [b.id, b]))
  return (edited ?? []).map(line => {
    const was = line?.id != null ? old.get(line.id) : undefined
    const oldQ = Number(was?.quantity), newQ = Number(line?.quantity), oldW = Number(was?.weight_g)
    let weight = null
    if (was && was.name === line.name && unitKey(was.unit) === unitKey(line.unit)
      && oldW > 0 && oldQ > 0 && newQ > 0) {
      weight = oldQ === newQ ? oldW : Math.round((oldW * newQ / oldQ) * 10) / 10
    }
    return { ...line, weight_g: weight !== null && weight >= 0.1 && weight <= 50000 ? weight : null }
  })
}
