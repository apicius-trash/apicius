// Recipe editing (ADR 0015): checking an edit before save_recipe_edit() checks it again.
import { describe, it, expect } from 'vitest'
import { EDIT_LIMITS, parseQuantity, checkRecipeEdit, canonicalGuess, ingredientsChanged, editFormFrom, saveModes, copyLabel, withOriginalFiles, reparseCheck, keepWeights, keepAmountEstimates,
  stepsFormFrom, addStep, removeStep, moveStep, stepsChanged, planStepPhotos, photosForSteps } from '@/lib/recipeEdit'

describe('parseQuantity', () => {
  it('reads whole numbers, decimals with . or , and fractions', () => {
    expect(parseQuantity('2')).toBe(2)
    expect(parseQuantity(' 1.5 ')).toBe(1.5)
    expect(parseQuantity('1,5')).toBe(1.5)
    expect(parseQuantity('1/2')).toBe(0.5)
    expect(parseQuantity('1 1/2')).toBe(1.5)
    expect(parseQuantity('½')).toBe(0.5)
  })
  it('an empty box is no quantity', () => {
    expect(parseQuantity('')).toBeNull()
    expect(parseQuantity(null)).toBeNull()
  })
  it('anything else is not a number', () => {
    expect(parseQuantity('a pinch')).toBeNaN()
    expect(parseQuantity('1/0')).toBeNaN()
    expect(parseQuantity('-2')).toBeNaN()
  })
})

const good = {
  name: '  Lentil stew ',
  prep: '10',
  cook: '',
  ingredients: [
    { id: 'i1', name: ' Red lentils ', quantity: '200', unit: 'g', preparation: 'rinsed' },
    { id: null, name: 'Onion', quantity: '1', unit: '', preparation: '' },
    { id: null, name: '', quantity: '', unit: '', preparation: '' }, // empty row: dropped
  ],
}

describe('checkRecipeEdit', () => {
  it('tidies a good edit and drops empty ingredient rows', () => {
    const r = checkRecipeEdit(good)
    expect(r.ok).toBe(true)
    expect(r.value).toEqual({
      name: 'Lentil stew',
      prep_time_minutes: 10,
      cook_time_minutes: null,
      ingredients: [
        { id: 'i1', name: 'Red lentils', quantity: 200, unit: 'g', preparation: 'rinsed' },
        { id: null, name: 'Onion', quantity: 1, unit: null, preparation: null },
      ],
    })
  })
  it('needs a name and at least one ingredient', () => {
    const r = checkRecipeEdit({ ...good, name: ' ', ingredients: [] })
    expect(r.ok).toBe(false)
    expect(r.errors.name).toBe('Give the recipe a name.')
    expect(r.errors.ingredients).toBe('Add at least one ingredient.')
  })
  it('checks times: whole minutes from 0 to 1440', () => {
    expect(checkRecipeEdit({ ...good, prep: '-5' }).errors.prep).toBe('Use whole minutes, 0 to 1440.')
    expect(checkRecipeEdit({ ...good, cook: '2000' }).errors.cook).toBe('Use whole minutes, 0 to 1440.')
    expect(checkRecipeEdit({ ...good, cook: '12.5' }).errors.cook).toBe('Use whole minutes, 0 to 1440.')
  })
  it('points at the ingredient row with a problem', () => {
    const r = checkRecipeEdit({ ...good, ingredients: [{ name: '', quantity: '2', unit: 'g' }, { name: 'Salt', quantity: 'lots' }] })
    expect(r.errors.rows).toEqual({ 0: 'Give this ingredient a name.', 1: 'Write the amount as a number, like 2, 1.5 or 1/2 — or leave it empty.' })
  })
  it('refuses links, code and hidden characters in what people type (ADR 0016)', () => {
    expect(checkRecipeEdit({ ...good, name: 'Stew www.spam.example' }).errors.name).toBe('Remove links and code from the name.')
    const r = checkRecipeEdit({ ...good, ingredients: [
      { name: '<b>Lentils</b>', quantity: '200', unit: 'g' },
      { name: 'Onion', unit: 'https://x.example' },
      { name: 'Salt', preparation: '<i>to taste</i>' },
      { name: 'Pepper', quantity: '1', unit: 'tsp', preparation: 'ground' },
    ] })
    expect(r.errors.rows).toEqual({
      0: 'Remove links and code from this ingredient.',
      1: 'Remove links and code from this ingredient.',
      2: 'Remove links and code from this ingredient.',
    })
  })
  it('accepts text pasted from websites or Word, silently dropping characters nobody can see', () => {
    const r = checkRecipeEdit({ ...good, name: '﻿Lentil stew‎', ingredients: [
      { name: 'Red​ lentils', quantity: '200', unit: 'g‮', preparation: 'rinsed⁦' },
    ] })
    expect(r.ok).toBe(true)
    expect(r.value.name).toBe('Lentil stew')
    expect(r.value.ingredients[0]).toMatchObject({ name: 'Red lentils', unit: 'g', preparation: 'rinsed' })
  })
  it('keeps to the limits', () => {
    const many = Array.from({ length: EDIT_LIMITS.ingredients + 1 }, (_, i) => ({ name: `Item ${i}` }))
    expect(checkRecipeEdit({ ...good, ingredients: many }).errors.ingredients).toBe(`At most ${EDIT_LIMITS.ingredients} ingredients.`)
    expect(checkRecipeEdit({ ...good, name: 'x'.repeat(EDIT_LIMITS.name + 1) }).errors.name).toBe(`Keep the name under ${EDIT_LIMITS.name} characters.`)
  })
})

describe('canonicalGuess (search name for new or renamed ingredients)', () => {
  it('lower-cases and tidies spaces and punctuation', () => {
    expect(canonicalGuess('  Red  Lentils, dried ')).toBe('red lentils dried')
  })
})

describe('ingredientsChanged', () => {
  const before = [{ id: 'i1', name: 'Red lentils', quantity: 200, unit: 'g', preparation: 'rinsed' }]
  it('is false when only the name or times changed', () => {
    expect(ingredientsChanged(before, [{ id: 'i1', name: 'Red lentils', quantity: 200, unit: 'g', preparation: 'rinsed' }])).toBe(false)
  })
  it('is true when an amount, a name or the list changed', () => {
    expect(ingredientsChanged(before, [{ ...before[0], quantity: 250 }])).toBe(true)
    expect(ingredientsChanged(before, [{ ...before[0], name: 'Green lentils' }])).toBe(true)
    expect(ingredientsChanged(before, [...before, { id: null, name: 'Onion', quantity: 1, unit: null, preparation: null }])).toBe(true)
  })
})

describe('editFormFrom', () => {
  it('fills the form from a recipe and its ingredients', () => {
    const form = editFormFrom({ name: 'Stew', prep_time_minutes: 10, cook_time_minutes: null }, [
      { id: 'i1', name: 'Lentils', quantity: 0.5, unit: 'kg', preparation: null },
    ])
    expect(form).toEqual({
      name: 'Stew', prep: '10', cook: '',
      ingredients: [{ id: 'i1', name: 'Lentils', quantity: '0.5', unit: 'kg', preparation: '' }],
    })
  })
})

describe('saveModes (ADR 0015 points 2–3)', () => {
  it('the uploader may replace or make a copy', () => {
    expect(saveModes({ uploaded_by: 'me' }, 'me')).toEqual(['replace', 'copy'])
  })
  it('everyone else makes a copy', () => {
    expect(saveModes({ uploaded_by: 'ann' }, 'me')).toEqual(['copy'])
    expect(saveModes({ uploaded_by: null }, 'me')).toEqual(['copy'])
  })
})

describe('copyLabel', () => {
  it('is null for a recipe that is not a copy', () => {
    expect(copyLabel({ is_copy: false }, null, 'me')).toBeNull()
  })
  it('names the original', () => {
    expect(copyLabel({ is_copy: true, uploaded_by: 'me' }, { name: 'Lentil stew' }, 'me')).toBe('Your edited copy of Lentil stew')
    expect(copyLabel({ is_copy: true, uploaded_by: 'ann' }, { name: 'Lentil stew' }, 'me')).toBe('An edited copy of Lentil stew')
  })
  it('says when the original was deleted', () => {
    expect(copyLabel({ is_copy: true, uploaded_by: 'me', copied_from: null }, null, 'me')).toBe('Your edited copy (the original was deleted)')
  })
})

describe('withOriginalFiles (a copy shows the original\'s files)', () => {
  const copy = { id: 'c1', is_copy: true, copied_from: 'o1', name: 'My stew', storage_path: null, cover_path: null, page_photos: [], page_images: [], source_url: 'https://x.test/stew' }
  const original = { id: 'o1', storage_path: 'recipes/ann/s.pdf', cover_path: 'covers/ann/c.jpg', page_photos: [], page_images: ['p/1.jpg'] }
  it('takes the file paths from the original and remembers whose step images to show', () => {
    expect(withOriginalFiles(copy, original)).toEqual({
      ...copy, storage_path: 'recipes/ann/s.pdf', cover_path: 'covers/ann/c.jpg', page_photos: [], page_images: ['p/1.jpg'], files_recipe_id: 'o1',
    })
  })
  it('leaves a recipe alone when there is no original', () => {
    expect(withOriginalFiles(copy, null)).toEqual({ ...copy, files_recipe_id: 'c1' })
    expect(withOriginalFiles({ id: 'r1', is_copy: false }, null)).toEqual({ id: 'r1', is_copy: false, files_recipe_id: 'r1' })
  })
})

describe('reparseCheck (ADR 0015 point 8)', () => {
  it('a recipe never edited: Reparse without a warning', () => {
    expect(reparseCheck({ is_copy: false, edited_at: null })).toEqual({ allowed: true, warning: null })
  })
  it('an edited recipe: Reparse after a warning naming who and when', () => {
    expect(reparseCheck({ is_copy: false, edited_at: '2026-12-06T09:15:00Z' }, 'Maria')).toEqual({
      allowed: true,
      warning: 'This recipe was edited by Maria on 6 Dec. Reparse reads the original again and replaces those edits.',
    })
  })
  it('names the editor as "someone" when not known', () => {
    expect(reparseCheck({ is_copy: false, edited_at: '2026-12-06T09:15:00Z' }).warning).toContain('edited by someone on 6 Dec')
  })
  it('a copy has no source of its own: no Reparse', () => {
    expect(reparseCheck({ is_copy: true, edited_at: '2026-12-06T09:15:00Z' }, 'Maria')).toEqual({ allowed: false, warning: null })
  })
})

describe('keepWeights (ADR 0026 point 10)', () => {
  const before = [
    { id: 'a', name: 'flour', quantity: 1, unit: 'cup', preparation: null, weight_g: 120 },
    { id: 'b', name: 'onion', quantity: 2, unit: null, preparation: null, weight_g: 300 },
    { id: 'c', name: 'salt', quantity: 1, unit: 'tsp', preparation: null, weight_g: null },
  ]
  const edit = (over, id = 'a') => ({ id, name: 'flour', quantity: 1, unit: 'cup', preparation: null, ...over })
  const weightOf = (edited, ids = before) => keepWeights([edited], ids)[0].weight_g

  it('keeps the weight of a line that did not change', () => {
    expect(weightOf(edit({}))).toBe(120)
  })

  it('keeps the weight when only the preparation note changes', () => {
    expect(weightOf(edit({ preparation: 'sifted' }))).toBe(120)
  })

  it('scales the weight by the same ratio when only the quantity changes', () => {
    expect(weightOf(edit({ quantity: 2 }))).toBe(240)
    expect(weightOf(edit({ quantity: 0.5 }))).toBe(60)
    expect(weightOf(edit({ id: 'b', name: 'onion', quantity: 3, unit: null }))).toBe(450)
  })

  it('rounds the scaled weight to one decimal', () => {
    expect(weightOf(edit({ quantity: 3 }), [{ ...before[0], quantity: 9, weight_g: 100 }])).toBe(33.3)
  })

  it('clears the weight when the name changes', () => {
    expect(weightOf(edit({ name: 'rye flour' }))).toBeNull()
    expect(weightOf(edit({ name: 'rye flour', quantity: 2 }))).toBeNull()
  })

  it('clears the weight when the unit changes', () => {
    expect(weightOf(edit({ unit: 'tbsp' }))).toBeNull()
    expect(weightOf(edit({ unit: null }))).toBeNull()
  })

  it('clears the weight when the amount becomes empty or zero, or there was none before', () => {
    expect(weightOf(edit({ quantity: null }))).toBeNull()
    expect(weightOf(edit({ quantity: 0 }))).toBeNull()
    expect(weightOf(edit({ quantity: 2 }), [{ ...before[0], quantity: null }])).toBeNull()
  })

  it('gives no weight to a new line, an unknown id, or a line that had none', () => {
    expect(weightOf(edit({ id: null }))).toBeNull()
    expect(weightOf(edit({ id: 'zzz' }))).toBeNull()
    expect(weightOf(edit({ id: 'c', name: 'salt', quantity: 2, unit: 'tsp' }))).toBeNull()
  })

  it('treats a missing unit the same as an empty one', () => {
    expect(weightOf(edit({ id: 'b', name: 'onion', quantity: 2, unit: '' }))).toBe(300)
  })

  it('keeps the other fields and the order of the lines', () => {
    const out = keepWeights([edit({ id: 'b', name: 'onion', quantity: 4, unit: null }), edit({})], before)
    expect(out.map(i => i.id)).toEqual(['b', 'a'])
    expect(out[0]).toMatchObject({ name: 'onion', quantity: 4, weight_g: 600 })
    expect(out[1]).toMatchObject({ name: 'flour', weight_g: 120 })
  })
})

// --- Editing steps (docs/adr/0028) ---

const stepRow = (text, photo = null, key = text) => ({ key, text, photo })

describe('stepsFormFrom', () => {
  it('pairs each step with its photo id, in order', () => {
    expect(stepsFormFrom(['Chop.', 'Fry.'], ['p1', null]))
      .toEqual([{ key: 's0', text: 'Chop.', photo: 'p1' }, { key: 's1', text: 'Fry.', photo: null }])
  })
  it('no photos, or fewer photos than steps, means no photo', () => {
    expect(stepsFormFrom(['A', 'B']).map(s => s.photo)).toEqual([null, null])
    expect(stepsFormFrom(['A', 'B'], ['p1']).map(s => s.photo)).toEqual(['p1', null])
  })
  it('no steps gives an empty list', () => {
    expect(stepsFormFrom(null, null)).toEqual([])
  })
})

describe('addStep, removeStep, moveStep (pure: the photo stays with its step)', () => {
  const list = [stepRow('A', 'p1'), stepRow('B', null), stepRow('C', 'p3')]

  it('adds an empty step with no photo after the given position, or at the end', () => {
    const after = addStep(list, 0)
    expect(after.map(s => s.text)).toEqual(['A', '', 'B', 'C'])
    expect(after[1].photo).toBeNull()
    expect(addStep(list).map(s => s.text)).toEqual(['A', 'B', 'C', ''])
  })
  it('a new step gets a key nobody has', () => {
    const keys = addStep(addStep(list), 0).map(s => s.key)
    expect(new Set(keys).size).toBe(5)
  })
  it('removes a step together with its photo', () => {
    expect(removeStep(list, 0).map(s => [s.text, s.photo])).toEqual([['B', null], ['C', 'p3']])
  })
  it('moves a step; its photo goes with it', () => {
    expect(moveStep(list, 2, 0).map(s => [s.text, s.photo])).toEqual([['C', 'p3'], ['A', 'p1'], ['B', null]])
    expect(moveStep(list, 0, 1).map(s => s.text)).toEqual(['B', 'A', 'C'])
  })
  it('moving outside the list, or to the same place, changes nothing', () => {
    expect(moveStep(list, 0, -1)).toEqual(list)
    expect(moveStep(list, 2, 3)).toEqual(list)
    expect(moveStep(list, 1, 1)).toEqual(list)
  })
  it('never changes the list it is given', () => {
    const copy = JSON.parse(JSON.stringify(list))
    addStep(list, 1); removeStep(list, 1); moveStep(list, 0, 2)
    expect(list).toEqual(copy)
  })
})

describe('checkRecipeEdit with steps', () => {
  const withSteps = (steps) => ({ ...good, steps })

  it('leaves steps out of the result when the form has none (steps untouched)', () => {
    expect('steps' in checkRecipeEdit(good).value).toBe(false)
  })
  it('keeps the text and photo of each step, tidied', () => {
    const r = checkRecipeEdit(withSteps([stepRow('  Chop   the onion. ', 'p1'), stepRow('Fry.')]))
    expect(r.ok).toBe(true)
    expect(r.value.steps).toEqual([{ text: 'Chop the onion.', photo: 'p1' }, { text: 'Fry.', photo: null }])
  })
  it('drops empty steps (the photo of an empty step goes with it)', () => {
    const r = checkRecipeEdit(withSteps([stepRow('A', 'p1'), stepRow('   ', 'p2'), stepRow('B')]))
    expect(r.value.steps.map(s => s.text)).toEqual(['A', 'B'])
  })
  it('needs at least one step', () => {
    const r = checkRecipeEdit(withSteps([stepRow('  ')]))
    expect(r.ok).toBe(false)
    expect(r.errors.steps).toMatch(/at least one step/i)
  })
  it('allows at most 40 steps', () => {
    const many = Array.from({ length: EDIT_LIMITS.steps + 1 }, (_, i) => stepRow(`Step ${i}`, null, `k${i}`))
    expect(checkRecipeEdit(withSteps(many)).errors.steps).toMatch(/40/)
    expect(checkRecipeEdit(withSteps(many.slice(0, EDIT_LIMITS.steps))).ok).toBe(true)
  })
  it('a step may be up to 1500 characters, and the message names the step', () => {
    const long = 'x'.repeat(EDIT_LIMITS.step + 1)
    const r = checkRecipeEdit(withSteps([stepRow('A'), stepRow(long)]))
    expect(r.ok).toBe(false)
    expect(r.errors.stepRows[1]).toMatch(/1500/)
    expect(checkRecipeEdit(withSteps([stepRow('x'.repeat(EDIT_LIMITS.step))])).ok).toBe(true)
  })
  it('refuses links and code in a step, like everywhere else (ADR 0016)', () => {
    const r = checkRecipeEdit(withSteps([stepRow('See <script>alert(1)</script>')]))
    expect(r.ok).toBe(false)
    expect(r.errors.stepRows[0]).toMatch(/links|code/i)
  })
  it('the step error index is the form row, even after empty rows are dropped', () => {
    const r = checkRecipeEdit(withSteps([stepRow(''), stepRow('x'.repeat(EDIT_LIMITS.step + 1))]))
    expect(Object.keys(r.errors.stepRows)).toEqual(['1'])
  })
  it('a photo is kept only once: a second step claiming it gets none', () => {
    const r = checkRecipeEdit(withSteps([stepRow('A', 'p1'), stepRow('B', 'p1')]))
    expect(r.value.steps.map(s => s.photo)).toEqual(['p1', null])
  })
})

describe('stepsChanged (editing steps resets the saved swap options)', () => {
  it('false for the same texts in the same order, whatever the spacing', () => {
    expect(stepsChanged(['A', 'B'], [{ text: 'A', photo: null }, { text: 'B', photo: 'p' }])).toBe(false)
  })
  it('true for a changed, added, removed or reordered step', () => {
    expect(stepsChanged(['A', 'B'], [{ text: 'A!' }, { text: 'B' }])).toBe(true)
    expect(stepsChanged(['A'], [{ text: 'A' }, { text: 'B' }])).toBe(true)
    expect(stepsChanged(['A', 'B'], [{ text: 'A' }])).toBe(true)
    expect(stepsChanged(['A', 'B'], [{ text: 'B' }, { text: 'A' }])).toBe(true)
  })
  it('false when no steps were sent (steps untouched)', () => {
    expect(stepsChanged(['A'], undefined)).toBe(false)
  })
})

describe('planStepPhotos (what happens to an original\'s step photo rows on save)', () => {
  const rows = [{ id: 'p1', step_index: 0 }, { id: 'p2', step_index: 1 }, { id: 'p3', step_index: 2 }]

  it('a moved step takes its photo to its new position', () => {
    const plan = planStepPhotos(rows, [{ text: 'C', photo: 'p3' }, { text: 'A', photo: 'p1' }, { text: 'B', photo: 'p2' }])
    expect(plan.keep).toEqual([{ id: 'p3', step_index: 0 }, { id: 'p1', step_index: 1 }, { id: 'p2', step_index: 2 }])
    expect(plan.remove).toEqual([])
  })
  it('a removed step loses its photo; a new step has none', () => {
    const plan = planStepPhotos(rows, [{ text: 'A', photo: 'p1' }, { text: 'new', photo: null }, { text: 'C', photo: 'p3' }])
    expect(plan.keep).toEqual([{ id: 'p1', step_index: 0 }, { id: 'p3', step_index: 2 }])
    expect(plan.remove).toEqual(['p2'])
  })
  it('a photo that does not belong to the recipe is ignored', () => {
    const plan = planStepPhotos(rows, [{ text: 'A', photo: 'zzz' }])
    expect(plan.keep).toEqual([])
    expect(plan.remove.sort()).toEqual(['p1', 'p2', 'p3'])
  })
})

describe('photosForSteps (which photo each step shows)', () => {
  const rows = [{ id: 'p1', step_index: 0, storage_path: 'a' }, { id: 'p2', step_index: 1, storage_path: 'b' }, { id: 'p3', step_index: 2, storage_path: 'c' }]

  it('an original shows the photo with its step number', () => {
    expect(photosForSteps(3, rows, null).map(r => r?.id ?? null)).toEqual(['p1', 'p2', 'p3'])
    expect(photosForSteps(4, [rows[1]], null).map(r => r?.id ?? null)).toEqual([null, 'p2', null, null])
  })
  it('a copy shows the original\'s photos its own steps point to', () => {
    expect(photosForSteps(3, rows, ['p3', null, 'p1']).map(r => r?.id ?? null)).toEqual(['p3', null, 'p1'])
  })
  it('a photo that no longer exists shows nothing', () => {
    expect(photosForSteps(2, rows, ['gone', 'p2']).map(r => r?.id ?? null)).toEqual([null, 'p2'])
  })
  it('a list shorter or longer than the steps is cut or padded', () => {
    expect(photosForSteps(2, rows, ['p1', 'p2', 'p3']).map(r => r?.id ?? null)).toEqual(['p1', 'p2'])
    expect(photosForSteps(3, rows, ['p1']).map(r => r?.id ?? null)).toEqual(['p1', null, null])
  })
  it('no steps, no photos', () => {
    expect(photosForSteps(0, rows, null)).toEqual([])
  })
})

describe('keepAmountEstimates (ADR 0036 point 8)', () => {
  const before = [
    { id: 'a', name: 'flour', quantity: 1, unit: 'cup', amount_estimated: true },
    { id: 'b', name: 'onion', quantity: 2, unit: null, amount_estimated: false },
  ]
  const edit = (over, id = 'a') => ({ id, name: 'flour', quantity: 1, unit: 'cup', preparation: null, ...over })
  const flag = (line) => keepAmountEstimates([line], before)[0].amount_estimated

  it('keeps the estimate of a line whose amount did not change', () => {
    expect(flag(edit({}))).toBe(true)
  })

  it('keeps it when only the preparation note changes', () => {
    expect(flag(edit({ preparation: 'sifted' }))).toBe(true)
  })

  it('clears it when the owner changes the amount, the unit or the name', () => {
    expect(flag(edit({ quantity: 2 }))).toBe(false)
    expect(flag(edit({ unit: 'tbsp' }))).toBe(false)
    expect(flag(edit({ name: 'rye flour' }))).toBe(false)
  })

  it('is false for a line that was not an estimate, a new line, or a line without an id', () => {
    expect(flag(edit({ id: 'b', name: 'onion', quantity: 2, unit: null }))).toBe(false)
    expect(flag(edit({ id: 'zzz' }))).toBe(false)
    expect(flag(edit({ id: undefined }))).toBe(false)
  })

  it('keeps every other field and copes with nothing', () => {
    expect(keepAmountEstimates([edit({ preparation: 'sifted' })], before)[0]).toMatchObject({ id: 'a', preparation: 'sifted' })
    expect(keepAmountEstimates(null, null)).toEqual([])
  })
})
