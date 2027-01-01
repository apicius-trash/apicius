// @vitest-environment node
// The one-off backfill of original names for older recipes (idea-original-name, PR 3): what is asked of Gemini for
// one recipe, and what its answer may change. Nothing but the name and the original name is ever touched.
import { describe, it, expect } from 'vitest'
import { ORIGINAL_NAME_BATCH, RECIPE_NAME_RULES, originalNamePrompt, originalNameUpdate } from '../../supabase/functions/_shared/originalNames.ts'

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
