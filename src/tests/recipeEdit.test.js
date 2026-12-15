// Recipe editing (ADR 0015): checking an edit before save_recipe_edit() checks it again.
import { describe, it, expect } from 'vitest'
import { EDIT_LIMITS, parseQuantity, checkRecipeEdit, canonicalGuess, ingredientsChanged, editFormFrom, saveModes, copyLabel, withOriginalFiles, reparseCheck, keepWeights } from '@/lib/recipeEdit'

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
