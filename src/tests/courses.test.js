// @vitest-environment node
// Recipe courses (docs/adr/0018, decided 11 Dec 2026): Gemini sets one course when it reads a recipe,
// the owner can change it, an admin backfill sets it for older recipes, and the catalogue filters by it.
import { describe, it, expect } from 'vitest'
import {
  COURSES, COURSE_BATCH, COURSE_PROMPT, cleanCourse, backfillPrompt, parseCourseBatch,
} from '../../supabase/functions/_shared/courses.ts'
import { cleanParsedRecipe } from '../../supabase/functions/_shared/recipeOutput.ts'
import { coursesInUse, filterByCourse } from '../lib/courses.js'

describe('COURSES', () => {
  it('lists the ten courses in the order they are shown', () => {
    expect(COURSES).toEqual(['Starters', 'Mains', 'Sides', 'Desserts', 'Baked goods', 'Breakfast', 'Soups', 'Drinks', 'Sauces', 'Other'])
  })
})

describe('cleanCourse', () => {
  it('accepts a course in any letter case, with spaces around it', () => {
    expect(cleanCourse('Mains')).toBe('Mains')
    expect(cleanCourse(' desserts ')).toBe('Desserts')
    expect(cleanCourse('BAKED GOODS')).toBe('Baked goods')
  })

  it('is null for anything else', () => {
    for (const v of ['Dinner', 'main', '', '   ', null, undefined, 3, ['Mains'], { course: 'Mains' }]) expect(cleanCourse(v), String(v)).toBeNull()
  })
})

describe('COURSE_PROMPT', () => {
  it('asks for a course field that is exactly one of the courses', () => {
    expect(COURSE_PROMPT).toMatch(/"course"/)
    for (const c of COURSES) expect(COURSE_PROMPT).toContain(c)
  })
})

describe('cleanParsedRecipe and the course', () => {
  const reply = (extra) => ({
    name: 'Tomato Soup', steps: ['Simmer.'], ingredients: [{ name: 'tomato', quantity: 4, unit: null }], ...extra,
  })

  it('keeps a valid course', () => {
    const r = cleanParsedRecipe(reply({ course: 'Soups' }))
    expect(r.ok).toBe(true)
    expect(r.recipe.course).toBe('Soups')
  })

  it('reads a course written in another letter case', () => {
    expect(cleanParsedRecipe(reply({ course: 'soups' })).recipe.course).toBe('Soups')
  })

  it('leaves the course empty when Gemini gives none or something else, without failing the recipe', () => {
    expect(cleanParsedRecipe(reply({})).recipe.course).toBeNull()
    expect(cleanParsedRecipe(reply({ course: 'Supper' })).recipe.course).toBeNull()
    expect(cleanParsedRecipe(reply({ course: 42 })).ok).toBe(true)
  })
})

describe('backfillPrompt', () => {
  const items = [
    { id: 'r1', name: 'Tomato Soup', ingredients: ['tomato', 'onion'] },
    { id: 'r2', name: 'Brownies', ingredients: Array.from({ length: 30 }, (_, i) => `ing${i}`) },
  ]

  it('names every recipe with its id, and the allowed courses', () => {
    const p = backfillPrompt(items)
    expect(p).toContain('r1')
    expect(p).toContain('Tomato Soup')
    expect(p).toContain('r2')
    for (const c of COURSES) expect(p).toContain(c)
  })

  it('shows at most 12 ingredients per recipe', () => {
    const p = backfillPrompt(items)
    expect(p).toContain('ing11')
    expect(p).not.toContain('ing12')
  })

  it('works through at most 25 recipes per call', () => {
    expect(COURSE_BATCH).toBe(25)
  })
})

describe('parseCourseBatch', () => {
  it('maps the asked ids to valid courses', () => {
    const raw = [{ id: 'r1', course: 'Soups' }, { id: 'r2', course: 'baked goods' }]
    expect(parseCourseBatch(raw, ['r1', 'r2'])).toEqual({ r1: 'Soups', r2: 'Baked goods' })
  })

  it('ignores ids that were not asked, invalid courses, repeats and junk entries', () => {
    const raw = [
      { id: 'r1', course: 'Soups' }, { id: 'r1', course: 'Mains' }, { id: 'zzz', course: 'Mains' },
      { id: 'r2', course: 'Supper' }, null, 'r3', { course: 'Mains' }, { id: 'r4', course: 5 },
    ]
    expect(parseCourseBatch(raw, ['r1', 'r2', 'r3', 'r4'])).toEqual({ r1: 'Soups' })
  })

  it('is empty for a reply that is not a list', () => {
    for (const raw of [null, undefined, 'Soups', 42, { r1: 'Soups' }]) expect(parseCourseBatch(raw, ['r1'])).toEqual({})
  })
})

describe('coursesInUse and filterByCourse', () => {
  const recipes = [
    { id: 1, course: 'Mains' }, { id: 2, course: 'Desserts' }, { id: 3, course: 'Mains' }, { id: 4, course: null }, { id: 5 },
  ]

  it('lists the courses at least one recipe has, in the order they are shown', () => {
    expect(coursesInUse(recipes)).toEqual(['Mains', 'Desserts'])
    expect(coursesInUse([])).toEqual([])
    expect(coursesInUse(null)).toEqual([])
  })

  it('keeps recipes with any of the chosen courses', () => {
    expect(filterByCourse(recipes, ['Desserts']).map(r => r.id)).toEqual([2])
    expect(filterByCourse(recipes, ['Mains', 'Desserts']).map(r => r.id)).toEqual([1, 2, 3])
  })

  it('returns the same list when no course is chosen', () => {
    expect(filterByCourse(recipes, [])).toBe(recipes)
    expect(filterByCourse(recipes, undefined)).toBe(recipes)
  })
})
