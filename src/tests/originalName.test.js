// The original name under a recipe's English name is shown in round brackets (fix-original-name-order). Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { originalNameLabel, needsRomanized } from '@/lib/originalName'

describe('originalNameLabel', () => {
  it('puts the original name in round brackets', () => {
    expect(originalNameLabel({ name: 'Ecuadorian Chicken Stew', original_name: 'Seco de pollo' })).toBe('(Seco de pollo)')
    expect(originalNameLabel({ name: 'Korean Beef Bibimbap', original_name: ' 소고기 비빔밥 ' })).toBe('(소고기 비빔밥)')
  })
  it('adds how it sounds, when known', () => {
    expect(originalNameLabel({ name: 'Jungle Curry', original_name: 'แกงป่า', original_name_romanized: 'kaeng pa' })).toBe('(แกงป่า, kaeng pa)')
  })
  it('does not repeat the recipe name', () => {
    expect(originalNameLabel({ name: 'Bibimbap', original_name: '비빔밥', original_name_romanized: 'bibimbap' })).toBe('(비빔밥)')
  })
  it('is null when there is no original name', () => {
    for (const recipe of [{ name: 'Beef Stew' }, { original_name: null }, { original_name: '  ' }, null, undefined]) {
      expect(originalNameLabel(recipe)).toBeNull()
    }
  })
})

describe('needsRomanized', () => {
  it('is true only for a name with letters that are not Latin', () => {
    for (const name of ['แกงป่า', '소고기 비빔밥', '麻婆豆腐', 'μουσακάς', 'борщ']) expect(needsRomanized(name)).toBe(true)
    for (const name of ['Seco de pollo', 'Phở bò', 'Crème brûlée', '', null, undefined]) expect(needsRomanized(name)).toBe(false)
  })
})
