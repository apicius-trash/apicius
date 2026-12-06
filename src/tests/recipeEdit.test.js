// Recipe editing (ADR 0015): checking an edit before save_recipe_edit() checks it again.
import { describe, it, expect } from 'vitest'
import { EDIT_LIMITS, parseQuantity, checkRecipeEdit, canonicalGuess, ingredientsChanged, editFormFrom } from '@/lib/recipeEdit'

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
