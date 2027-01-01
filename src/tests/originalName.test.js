// The original name under a recipe's English name is shown in round brackets (fix-original-name-order). Pure; no I/O.
import { describe, it, expect } from 'vitest'
import { originalNameLabel } from '@/lib/originalName'

describe('originalNameLabel', () => {
  it('puts the original name in round brackets', () => {
    expect(originalNameLabel({ name: 'Ecuadorian Chicken Stew', original_name: 'Seco de pollo' })).toBe('(Seco de pollo)')
    expect(originalNameLabel({ name: 'Korean Beef Bibimbap', original_name: ' 소고기 비빔밥 ' })).toBe('(소고기 비빔밥)')
  })
  it('is null when there is no original name', () => {
    for (const recipe of [{ name: 'Beef Stew' }, { original_name: null }, { original_name: '  ' }, null, undefined]) {
      expect(originalNameLabel(recipe)).toBeNull()
    }
  })
})
