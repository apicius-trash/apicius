import { describe, it, expect } from 'vitest'
import {
  MENU_LIMITS, checkMenuName, checkMenuNote, checkGuests, groupMenuByCourse,
  addMenuEntry, removeMenuEntry, moveMenuEntry, setEntryCourse, menuPicks, entryServings, setEntryServings,
} from '@/lib/menus'

const entry = (recipe_id, course, position) => ({ recipe_id, course, position })

describe('checkMenuName', () => {
  it('trims and squeezes spaces', () => {
    expect(checkMenuName('  Christmas   dinner ')).toEqual({ ok: true, name: 'Christmas dinner' })
  })
  it('needs a name', () => {
    expect(checkMenuName('   ').ok).toBe(false)
    expect(checkMenuName(undefined).ok).toBe(false)
  })
  it('stops at 80 characters', () => {
    expect(checkMenuName('x'.repeat(MENU_LIMITS.name)).ok).toBe(true)
    expect(checkMenuName('x'.repeat(MENU_LIMITS.name + 1)).ok).toBe(false)
  })
})

describe('checkMenuNote', () => {
  it('turns a blank note into null', () => {
    expect(checkMenuNote('  ')).toEqual({ ok: true, note: null })
    expect(checkMenuNote(undefined)).toEqual({ ok: true, note: null })
  })
  it('keeps a note, trimmed', () => {
    expect(checkMenuNote(' Bring wine ')).toEqual({ ok: true, note: 'Bring wine' })
  })
  it('stops at 500 characters', () => {
    expect(checkMenuNote('x'.repeat(500)).ok).toBe(true)
    expect(checkMenuNote('x'.repeat(501)).ok).toBe(false)
  })
})

describe('checkGuests', () => {
  it('accepts whole numbers from 1 to 100, typed or as text', () => {
    expect(checkGuests(8)).toEqual({ ok: true, guests: 8 })
    expect(checkGuests('12')).toEqual({ ok: true, guests: 12 })
    expect(checkGuests(1).ok).toBe(true)
    expect(checkGuests(100).ok).toBe(true)
  })
  it('rejects everything else', () => {
    for (const value of [0, 101, -3, 2.5, '', null, undefined, 'many', NaN]) expect(checkGuests(value).ok).toBe(false)
  })
})

describe('groupMenuByCourse', () => {
  it('lists courses in the order of a meal and entries by position', () => {
    const groups = groupMenuByCourse([
      entry('d', 'Desserts', 4), entry('m2', 'Mains', 3), entry('s', 'Starters', 1), entry('m1', 'Mains', 2),
    ])
    expect(groups.map((g) => g.course)).toEqual(['Starters', 'Mains', 'Desserts'])
    expect(groups[1].entries.map((e) => e.recipe_id)).toEqual(['m1', 'm2'])
  })
  it('puts a drink first, soup before the main and sides after it', () => {
    const groups = groupMenuByCourse([
      entry('a', 'Sides', 1), entry('b', 'Soups', 2), entry('c', 'Mains', 3), entry('d', 'Drinks', 4),
    ])
    expect(groups.map((g) => g.course)).toEqual(['Drinks', 'Soups', 'Mains', 'Sides'])
  })
  it('files an entry without a course under Other, last', () => {
    const groups = groupMenuByCourse([entry('x', null, 1), entry('m', 'Mains', 2)])
    expect(groups.map((g) => g.course)).toEqual(['Mains', 'Other'])
  })
  it('keeps each entry as it was and leaves out empty courses', () => {
    const e = entry('m', 'Mains', 7)
    const groups = groupMenuByCourse([e])
    expect(groups).toHaveLength(1)
    expect(groups[0].entries[0]).toEqual(e)
  })
  it('is empty for an empty menu', () => {
    expect(groupMenuByCourse([])).toEqual([])
    expect(groupMenuByCourse(undefined)).toEqual([])
  })
})

describe('addMenuEntry', () => {
  it('adds the recipe last, with its own course', () => {
    const result = addMenuEntry([entry('a', 'Starters', 1)], { id: 'b', course: 'Mains' })
    expect(result.ok).toBe(true)
    expect(result.entries).toEqual([entry('a', 'Starters', 1), entry('b', 'Mains', 2)])
  })
  it('gives a recipe without a course no course', () => {
    expect(addMenuEntry([], { id: 'b' }).entries).toEqual([entry('b', null, 1)])
  })
  it('does not add a recipe twice', () => {
    const result = addMenuEntry([entry('a', 'Mains', 1)], { id: 'a', course: 'Mains' })
    expect(result.ok).toBe(false)
    expect(result.message).toBe('That recipe is already on the menu.')
  })
  it('stops at 30 recipes', () => {
    const full = Array.from({ length: MENU_LIMITS.recipes }, (_, i) => entry(`r${i}`, 'Mains', i + 1))
    const result = addMenuEntry(full, { id: 'extra', course: 'Mains' })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('30')
  })
  it('does not change the list it was given', () => {
    const list = [entry('a', 'Mains', 1)]
    addMenuEntry(list, { id: 'b' })
    expect(list).toHaveLength(1)
  })
})

describe('removeMenuEntry', () => {
  it('removes the recipe and counts positions from 1 again', () => {
    const list = [entry('a', 'Starters', 1), entry('b', 'Mains', 2), entry('c', 'Desserts', 3)]
    expect(removeMenuEntry(list, 'b')).toEqual([entry('a', 'Starters', 1), entry('c', 'Desserts', 2)])
  })
  it('leaves the list alone for a recipe that is not on it', () => {
    const list = [entry('a', 'Starters', 1)]
    expect(removeMenuEntry(list, 'zzz')).toEqual(list)
  })
})

describe('moveMenuEntry', () => {
  const list = [entry('a', 'Mains', 1), entry('b', 'Mains', 2), entry('c', 'Mains', 3)]
  it('moves a recipe up or down by one', () => {
    expect(moveMenuEntry(list, 'b', -1).map((e) => e.recipe_id)).toEqual(['b', 'a', 'c'])
    expect(moveMenuEntry(list, 'b', 1).map((e) => e.recipe_id)).toEqual(['a', 'c', 'b'])
  })
  it('renumbers positions from 1', () => {
    expect(moveMenuEntry(list, 'c', -1).map((e) => e.position)).toEqual([1, 2, 3])
  })
  it('does nothing at the ends', () => {
    expect(moveMenuEntry(list, 'a', -1)).toEqual(list)
    expect(moveMenuEntry(list, 'c', 1)).toEqual(list)
  })
})

describe('setEntryCourse', () => {
  const list = [entry('a', 'Mains', 1), entry('b', 'Mains', 2)]
  it('changes the course of one entry only', () => {
    const result = setEntryCourse(list, 'a', 'Starters')
    expect(result.ok).toBe(true)
    expect(result.entries[0].course).toBe('Starters')
    expect(result.entries[1].course).toBe('Mains')
  })
  it('can clear the course', () => {
    expect(setEntryCourse(list, 'a', null).entries[0].course).toBeNull()
  })
  it('refuses a course that is not on the list', () => {
    expect(setEntryCourse(list, 'a', 'Brunch').ok).toBe(false)
  })
})

describe('menuPicks (what "Add to shopping list" puts in the household picks)', () => {
  it('gives every recipe, in order, with the guest count as servings', () => {
    const list = [entry('b', 'Mains', 2), entry('a', 'Starters', 1)]
    expect(menuPicks(list, 8)).toEqual([
      { recipe_id: 'a', servings: 8, swap_id: null, swap_mode: null },
      { recipe_id: 'b', servings: 8, swap_id: null, swap_mode: null },
    ])
  })
  it('carries the swap chosen for a recipe, so what you shop for is what you cook', () => {
    const list = [{ ...entry('a', 'Mains', 1), swap_id: 's1', swap_mode: 'half' }, entry('b', 'Mains', 2)]
    const [a, b] = menuPicks(list, 6)
    expect(a).toMatchObject({ swap_id: 's1', swap_mode: 'half' })
    expect(b).toMatchObject({ swap_id: null, swap_mode: null })
  })
  it('reads a swap without a mode as all', () => {
    expect(menuPicks([{ ...entry('a', 'Mains', 1), swap_id: 's1' }], 2)[0].swap_mode).toBe('all')
  })
  it('is empty for an empty menu', () => {
    expect(menuPicks([], 4)).toEqual([])
  })
})

describe('entryServings (a dish\'s own servings, else the menu\'s)', () => {
  it('uses the dish number when it has one', () => {
    expect(entryServings({ recipe_id: 'a', servings: 6 }, 4)).toBe(6)
  })
  it('uses the menu number when the dish has none', () => {
    expect(entryServings({ recipe_id: 'a' }, 4)).toBe(4)
    expect(entryServings({ recipe_id: 'a', servings: null }, 4)).toBe(4)
  })
  it('ignores a number that is not usable', () => {
    expect(entryServings({ recipe_id: 'a', servings: 0 }, 4)).toBe(4)
    expect(entryServings({ recipe_id: 'a', servings: 2.5 }, 4)).toBe(4)
    expect(entryServings({ recipe_id: 'a', servings: '6' }, 4)).toBe(4)
  })
})

describe('setEntryServings', () => {
  const list = [entry('a', 'Mains', 1), entry('b', 'Sides', 2)]
  it('sets one dish and leaves the others alone', () => {
    const result = setEntryServings(list, 'b', 8)
    expect(result.ok).toBe(true)
    expect(result.entries.find(e => e.recipe_id === 'b').servings).toBe(8)
    expect(result.entries.find(e => e.recipe_id === 'a').servings).toBeUndefined()
  })
  it('takes the number as typed text', () => {
    expect(setEntryServings(list, 'a', ' 6 ').entries[0].servings).toBe(6)
  })
  it('clears the dish number when the box is emptied', () => {
    const set = setEntryServings(list, 'a', 6).entries
    expect(setEntryServings(set, 'a', '').entries[0].servings).toBeNull()
  })
  it('refuses anything but a whole number from 1 to 100', () => {
    for (const bad of [0, 101, 2.5, 'abc', -3]) {
      const result = setEntryServings(list, 'a', bad)
      expect(result.ok).toBe(false)
      expect(result.message).toMatch(/whole number/)
    }
  })
})

describe('menuPicks with a servings number per dish', () => {
  it('scales a dish to its own number and the others to the menu\'s', () => {
    const picks = menuPicks([{ recipe_id: 'a', course: 'Mains', position: 1, servings: 6 }, entry('b', 'Sides', 2)], 4)
    expect(picks.map(p => [p.recipe_id, p.servings])).toEqual([['a', 6], ['b', 4]])
  })
})
