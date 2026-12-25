import { describe, it, expect } from 'vitest'
import { swapChoices, entrySwapValue, setEntrySwap, menuItems } from '@/lib/menuSwaps'

// A swap per menu recipe (docs/adr/0033, point 10): the dropdown in the menu editor and what is saved.
const row = (id, direction, title, extra = {}) => ({ id, direction, title, batch: 1, position: 1, ...extra })
const chicken = { id: 'r1', diet: 'meat', protein_source: 'Chicken' }
const rows = [row('s1', 'to_vegetarian', 'Halloumi'), row('s2', 'to_vegan', 'Tofu'), row('s3', 'mixed_vegetarian_vegan', 'Chickpeas')]
const entry = (recipe_id, position, extra = {}) => ({ recipe_id, course: 'Mains', position, ...extra })

describe('swapChoices', () => {
  it('starts with the recipe as written', () => {
    expect(swapChoices(chicken, rows)[0]).toEqual({ value: '', label: 'As written' })
  })
  it('offers a saved option for everyone and half and half, and a pair only half and half', () => {
    const values = swapChoices(chicken, rows).map((c) => c.value)
    expect(values).toEqual(['', 's1:all', 's1:half', 's2:all', 's2:half', 's3:half'])
  })
  it('says in words what each does and the option name', () => {
    const labels = Object.fromEntries(swapChoices(chicken, rows).map((c) => [c.value, c.label]))
    expect(labels['s1:all']).toBe('All vegetarian – Halloumi')
    expect(labels['s1:half']).toBe('Meat + vegetarian – Halloumi')
    expect(labels['s2:all']).toBe('All vegan – Tofu')
    expect(labels['s3:half']).toBe('Vegetarian + vegan – Chickpeas')
  })
  it('lists the options in a fixed order whatever order the rows came in', () => {
    const shuffled = [rows[2], rows[1], rows[0]]
    expect(swapChoices(chicken, shuffled).map((c) => c.value)).toEqual(['', 's1:all', 's1:half', 's2:all', 's2:half', 's3:half'])
  })
  it('is only the original when there are no saved options', () => {
    expect(swapChoices(chicken, [])).toEqual([{ value: '', label: 'As written' }])
    expect(swapChoices(chicken, null)).toEqual([{ value: '', label: 'As written' }])
  })
  it('skips a row with an unknown direction and drops a missing title from the label', () => {
    const choices = swapChoices(chicken, [row('x', 'sideways', 'Odd'), row('s1', 'to_vegetarian', '')])
    expect(choices.map((c) => c.value)).toEqual(['', 's1:all', 's1:half'])
    expect(choices[1].label).toBe('All vegetarian')
  })
  it('reads the options of a vegetarian recipe as going to meat', () => {
    const veg = { id: 'r2', diet: 'vegetarian' }
    const labels = swapChoices(veg, [row('m1', 'to_meat', 'Chicken')]).map((c) => c.label)
    expect(labels).toEqual(['As written', 'All with meat – Chicken', 'Meat + vegetarian – Chicken'])
  })
})

describe('entrySwapValue', () => {
  const choices = swapChoices(chicken, rows)
  it('is the dropdown value of the saved swap', () => {
    expect(entrySwapValue(entry('r1', 1, { swap_id: 's2', swap_mode: 'half' }), choices)).toBe('s2:half')
  })
  it('is as written for no swap, or a swap the dropdown no longer has', () => {
    expect(entrySwapValue(entry('r1', 1), choices)).toBe('')
    expect(entrySwapValue(entry('r1', 1, { swap_id: null, swap_mode: null }), choices)).toBe('')
    expect(entrySwapValue(entry('r1', 1, { swap_id: 'gone', swap_mode: 'all' }), choices)).toBe('')
  })
  it('reads a swap without a mode as all', () => {
    expect(entrySwapValue(entry('r1', 1, { swap_id: 's1' }), choices)).toBe('s1:all')
  })
})

describe('setEntrySwap', () => {
  const list = [entry('a', 1), entry('b', 2)]
  it('sets the swap and mode of that recipe only', () => {
    const out = setEntrySwap(list, 'b', 's1:half')
    expect(out[1]).toMatchObject({ recipe_id: 'b', swap_id: 's1', swap_mode: 'half' })
    expect(out[0]).toEqual(list[0])
  })
  it('clears both with an empty value', () => {
    const set = setEntrySwap(list, 'a', 's1:all')
    expect(setEntrySwap(set, 'a', '')[0]).toMatchObject({ swap_id: null, swap_mode: null })
  })
  it('ignores a value that is not an id and a mode', () => {
    expect(setEntrySwap(list, 'a', 'nonsense')).toEqual(list)
    expect(setEntrySwap(list, 'a', 's1:some')).toEqual(list)
  })
  it('does not change its input', () => {
    const copy = JSON.parse(JSON.stringify(list))
    setEntrySwap(list, 'a', 's1:all')
    expect(list).toEqual(copy)
  })
})

describe('menuItems (what save_menu receives)', () => {
  it('gives recipe, course, swap and mode in menu order', () => {
    const items = menuItems([entry('b', 2, { swap_id: 's1', swap_mode: 'half' }), entry('a', 1)])
    expect(items).toEqual([
      { recipe_id: 'a', course: 'Mains', swap_id: null, swap_mode: null, servings: null },
      { recipe_id: 'b', course: 'Mains', swap_id: 's1', swap_mode: 'half', servings: null },
    ])
  })
  it('sends no mode without a swap, and all for a swap without a mode', () => {
    const items = menuItems([entry('a', 1, { swap_id: null, swap_mode: 'half' }), entry('b', 2, { swap_id: 's1' })])
    expect(items[0]).toMatchObject({ swap_id: null, swap_mode: null })
    expect(items[1]).toMatchObject({ swap_id: 's1', swap_mode: 'all' })
  })
  it('sends a missing course as null', () => {
    expect(menuItems([{ recipe_id: 'a', position: 1 }])[0].course).toBeNull()
  })
})

describe('menuItems carries each dish\'s servings', () => {
  it('sends the number when a dish has one and null when it uses the menu\'s', () => {
    const items = menuItems([entry('b', 2), entry('a', 1, { servings: 6 })])
    expect(items.map(i => [i.recipe_id, i.servings])).toEqual([['a', 6], ['b', null]])
  })
})
