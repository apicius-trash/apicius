// Recipe editing (ADR 0015, 0028): the name, the ingredients and their amounts, the times and the steps.
// Pure: checks and tidies the edit form before save_recipe_edit(), which checks it again.

import { isPlainText, tidyTyped } from '../../supabase/functions/_shared/recipeOutput.ts'

export const EDIT_LIMITS = { name: 200, ingredients: 100, ingredientName: 120, unit: 20, preparation: 120, minutes: 1440, quantity: 100000, steps: 40, step: 1500 }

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
 * With form.steps (ADR 0028: [{ key, text, photo }]) the result also has steps: [{ text, photo }] and the errors
 * steps (how many) and stepRows ({ [index]: message }, index into the form's step rows); without it the steps
 * are left alone. Empty steps are dropped; a step photo can belong to only one step.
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

  let steps
  if (Array.isArray(form?.steps)) {
    const stepRows = {}
    const used = new Set()
    steps = []
    form.steps.forEach((row, i) => {
      const text = clean(row?.text)
      if (!text) return // empty step: dropped, its photo with it
      if (text.length > EDIT_LIMITS.step) stepRows[i] = `Keep this step under ${EDIT_LIMITS.step} characters.`
      else if (!isPlainText(text)) stepRows[i] = 'Remove links and code from this step.'
      const photo = typeof row?.photo === 'string' && row.photo && !used.has(row.photo) ? row.photo : null
      if (photo) used.add(photo)
      steps.push({ text, photo })
    })
    if (Object.keys(stepRows).length) errors.stepRows = stepRows
    if (steps.length === 0) errors.steps = 'Add at least one step.'
    else if (steps.length > EDIT_LIMITS.steps) errors.steps = `At most ${EDIT_LIMITS.steps} steps.`
  }

  const ok = Object.keys(errors).length === 0
  const value = ok ? { name, prep_time_minutes: prep.value, cook_time_minutes: cook.value, ingredients } : null
  if (value && steps) value.steps = steps
  return { ok, errors, value }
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

/**
 * The edit form's ingredient lines with `amount_estimated` set again (ADR 0036 point 8). A line keeps
 * its estimate only while its name, unit and amount are what they were: once the owner changes the
 * amount the number is theirs and no longer a guess. New lines and lines that were not estimates get false.
 */
export function keepAmountEstimates(edited, before) {
  const old = new Map((before ?? []).filter(b => b?.id != null).map(b => [b.id, b]))
  return (edited ?? []).map(line => {
    const was = line?.id != null ? old.get(line.id) : undefined
    const same = was?.amount_estimated === true && was.name === line.name
      && unitKey(was.unit) === unitKey(line.unit) && Number(was.quantity) === Number(line.quantity)
    return { ...line, amount_estimated: Boolean(same) }
  })
}

// --- Editing steps (docs/adr/0028) ---

/** The edit form's steps: [{ key, text, photo }], one per step, photo = the id of the step's photo row or null. */
export function stepsFormFrom(steps, photoIds) {
  return (steps ?? []).map((text, i) => ({ key: `s${i}`, text: text ?? '', photo: photoIds?.[i] ?? null }))
}

/** A new empty step after position `after` (at the end when no position is given). Never changes the list. */
export function addStep(list, after) {
  const keys = new Set(list.map(s => s.key))
  let n = list.length
  while (keys.has(`n${n}`)) n++
  const at = Number.isInteger(after) ? Math.min(Math.max(after + 1, 0), list.length) : list.length
  return [...list.slice(0, at), { key: `n${n}`, text: '', photo: null }, ...list.slice(at)]
}

/** The list without the step at `index` (its photo goes with it). */
export function removeStep(list, index) {
  return list.filter((_, i) => i !== index)
}

/** The list with the step at `from` moved to `to`, photo and all; the same list when either is outside it. */
export function moveStep(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = [...list]
  const [step] = next.splice(from, 1)
  next.splice(to, 0, step)
  return next
}

/** Whether the steps' texts differ from before (then the saved swap options are deleted). False when no steps were sent. */
export function stepsChanged(before, after) {
  if (!Array.isArray(after)) return false
  const old = before ?? []
  return old.length !== after.length || old.some((text, i) => clean(text) !== clean(after[i]?.text))
}

/**
 * What happens to an original's step photo rows on save: each step keeps the photo it names at its new
 * position; rows no step names are removed. A step naming a photo the recipe does not have, or one already
 * used, gets none. → { keep: [{ id, step_index }], remove: [id] }.
 */
export function planStepPhotos(rows, steps) {
  const own = new Set((rows ?? []).map(r => r.id))
  const used = new Set()
  const keep = []
  ;(steps ?? []).forEach((step, i) => {
    const id = step?.photo
    if (id && own.has(id) && !used.has(id)) {
      used.add(id)
      keep.push({ id, step_index: i })
    }
  })
  return { keep, remove: [...own].filter(id => !used.has(id)) }
}

/**
 * The photo row each step shows, as a list the length of the steps (null = none). `rows` are the original's
 * recipe_step_images rows. An original shows the row with the step's own number; a copy (photoIds = its
 * step_photo_ids) shows the rows its steps point to, so reordering the original never moves them.
 */
export function photosForSteps(stepCount, rows, photoIds) {
  if (!(stepCount > 0)) return []
  const byIndex = new Map((rows ?? []).map(r => [r.step_index, r]))
  const byId = new Map((rows ?? []).map(r => [r.id, r]))
  return Array.from({ length: stepCount }, (_, i) => {
    if (Array.isArray(photoIds)) return photoIds[i] ? (byId.get(photoIds[i]) ?? null) : null
    return byIndex.get(i) ?? null
  })
}
