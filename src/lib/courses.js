// Recipe course chips in the catalogue (docs/adr/0018). Pure; tested in src/tests/courses.test.js.
import { COURSES } from '../../supabase/functions/_shared/courses.ts'

/** The courses at least one of the recipes has, in the order they are shown (for the filter chips). */
export function coursesInUse(recipes) {
  const used = new Set((recipes ?? []).map((r) => r?.course).filter(Boolean))
  return COURSES.filter((c) => used.has(c))
}

/** The recipes with any of the chosen courses; the same array when none is chosen. */
export function filterByCourse(recipes, chosen) {
  if (!chosen || chosen.length === 0) return recipes
  return recipes.filter((r) => chosen.includes(r.course))
}
