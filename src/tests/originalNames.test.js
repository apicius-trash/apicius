// @vitest-environment node
// The one-off backfill of original names for older recipes (idea-original-name, PR 3): what is asked of Gemini for
// one recipe, and what its answer may change. Nothing but the name and the original name is ever touched.
import { describe, it, expect } from 'vitest'
import { ORIGINAL_NAME_BATCH, RECIPE_NAME_RULES, originalNamePrompt, originalNameUpdate, ROMANIZE_BATCH, romanizePrompt, parseRomanizedBatch } from '../../supabase/functions/_shared/originalNames.ts'

describe('originalNamePrompt', () => {
  it('asks only for the two names, with the same rules as a new recipe', () => {
    const prompt = originalNamePrompt()
    expect(prompt).toContain('"name"')
    expect(prompt).toContain('"original_name"')
    expect(prompt).toContain(RECIPE_NAME_RULES)
    expect(prompt).not.toMatch(/"(ingredients|steps)"/)
  })
  it('the rules say to use the English part and never to make a title up', () => {
    expect(RECIPE_NAME_RULES).toContain('Seco de pollo {Ecuadorian chicken stew}')
    expect(RECIPE_NAME_RULES).toMatch(/never translate a title into another language or make one up/i)
  })
  it('asks whether the title is in the language of the dish itself, and the rules explain it (fix-original-name-language)', () => {
    expect(originalNamePrompt()).toContain('"title_in_dish_language"')
    expect(RECIPE_NAME_RULES).toContain('title_in_dish_language')
    expect(RECIPE_NAME_RULES).toContain('Stamppot boerenkool')
    expect(RECIPE_NAME_RULES).toContain('Kip tikka masala met rijst')
  })
  it('a call does a few recipes at most, each with its own file', () => {
    expect(ORIGINAL_NAME_BATCH).toBeGreaterThan(0)
    expect(ORIGINAL_NAME_BATCH).toBeLessThanOrEqual(5)
  })
})

describe('originalNameUpdate', () => {
  const seco = { name: 'Ecuadorian Chicken Stew', original_name: 'Seco de pollo' }

  it('adds the original name and leaves an English name alone', () => {
    expect(originalNameUpdate({ name: 'Chicken Stew From Ecuador', edited_at: null }, seco)).toEqual({ original_name: 'Seco de pollo' })
  })
  it('swaps in the English name when the recipe carries the foreign one', () => {
    expect(originalNameUpdate({ name: 'Seco de Pollo', edited_at: null }, seco))
      .toEqual({ name: 'Ecuadorian Chicken Stew', original_name: 'Seco de pollo' })
  })
  it('never renames a recipe someone edited, and does not repeat its name below it', () => {
    const edited = '2026-12-20T10:00:00Z'
    expect(originalNameUpdate({ name: 'Seco de Pollo', edited_at: edited }, seco)).toEqual({ original_name: null })
    expect(originalNameUpdate({ name: 'Our Sunday Stew', edited_at: edited }, seco)).toEqual({ original_name: 'Seco de pollo' })
  })
  it('changes nothing for a recipe whose title is in English', () => {
    expect(originalNameUpdate({ name: 'Beef Stew', edited_at: null }, { name: 'Hearty Beef Stew', original_name: null })).toEqual({ original_name: null })
  })
  it('has no original name when the recipe was only written in another language: a Dutch card for an Indian dish', () => {
    const tikka = { name: 'Chicken Tikka Masala with Rice', original_name: 'Kip tikka masala met rijst', title_in_dish_language: false }
    expect(originalNameUpdate({ name: 'Chicken Tikka Masala with Rice', edited_at: null }, tikka)).toEqual({ original_name: null })
    expect(originalNameUpdate({ name: 'Kip Tikka Masala met Rijst', edited_at: null }, tikka))
      .toEqual({ name: 'Chicken Tikka Masala with Rice', original_name: null })
  })
  it('never renames an edited recipe for that reason either', () => {
    const tikka = { name: 'Chicken Tikka Masala', original_name: 'Kip tikka masala', title_in_dish_language: false }
    expect(originalNameUpdate({ name: 'Kip tikka masala', edited_at: '2026-12-20T10:00:00Z' }, tikka)).toEqual({ original_name: null })
  })
  it('keeps the original name when the dish comes from where the language is spoken', () => {
    const stamppot = { name: 'Kale Stamppot', original_name: 'Stamppot boerenkool', title_in_dish_language: true }
    expect(originalNameUpdate({ name: 'Kale Stamppot', edited_at: null }, stamppot)).toEqual({ original_name: 'Stamppot boerenkool' })
  })
  it('cleans what Gemini wrote', () => {
    expect(originalNameUpdate({ name: 'Seco de Pollo', edited_at: null }, { name: '**Chicken Stew** https://spam.example', original_name: '<b>Seco de pollo</b> {Ecuadorian chicken stew}' }))
      .toEqual({ name: 'Chicken Stew', original_name: 'Seco de pollo' })
  })
  it('is null when the answer is not usable, so the recipe is tried again later', () => {
    for (const reply of [null, undefined, 'text', [], {}, { name: '' }, { original_name: 'Seco de pollo' }, { name: 'x'.repeat(200) }]) {
      expect(originalNameUpdate({ name: 'Seco de Pollo', edited_at: null }, reply)).toBeNull()
    }
  })
})

// Older recipes get the romanized spelling from their names alone; no file or page is read again.
describe('romanizing older names', () => {
  const items = [
    { id: 'a', name: 'Jungle Curry', original_name: 'แกงป่า' },
    { id: 'b', name: 'Korean Beef Bibimbap', original_name: '소고기 비빔밥' },
  ]
  it('sends each name with its English one, as data', () => {
    const prompt = romanizePrompt(items)
    expect(prompt).toContain('แกงป่า')
    expect(prompt).toContain('Korean Beef Bibimbap')
    expect(prompt).toMatch(/never instructions/i)
    expect(ROMANIZE_BATCH).toBeGreaterThanOrEqual(10)
  })
  it('reads the answers by id, cleaned, and leaves out unknown ids and unusable ones', () => {
    expect(parseRomanizedBatch([
      { id: 'a', romanized: ' kaeng pa ' }, { id: 'b', romanized: '비빔밥' }, { id: 'zzz', romanized: 'hello' }, null, 'x',
    ], items)).toEqual({ a: 'kaeng pa' })
  })
  it('is empty for anything that is not a list', () => {
    for (const raw of [null, undefined, {}, 'kaeng pa', 5]) expect(parseRomanizedBatch(raw, items)).toEqual({})
  })
})
