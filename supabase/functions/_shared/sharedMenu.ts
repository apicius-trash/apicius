// Menu links (docs/adr/0031): what the public menu page may show, and when a menu link works.
// Pure, no Deno or Supabase imports, so Vitest can run it. Recipes themselves go through publicRecipeView.
import { COURSES } from './courses.ts'
import { linkState, type LinkRow, type LinkState } from './sharedRecipe.ts'

/** Whether a menu link still works. A stopped or ended link is reported first; then a menu with nothing left to show. */
export function menuLinkState(link: LinkRow | null | undefined, visibleRecipes: number, now: number): LinkState {
  return linkState(link, link ? { status: visibleRecipes > 0 ? 'ready' : 'hidden', owner_suspended: false } : null, now)
}

const text = (value: unknown): string | null => {
  const clean = typeof value === 'string' ? value.trim() : ''
  return clean || null
}
const minutes = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null)

export interface MenuItem {
  position: number
  course: string | null
  coverUrl: string | null | undefined
  recipe: Record<string, any>
}

// The only thing the public menu page ever receives: a whitelist. A card holds a number (its position, used in
// the address of its recipe), course, name, cover and times: no ids, household, people or recipe text.
export function publicMenuView(menu: Record<string, any>, items: MenuItem[] | null | undefined) {
  const guests = Number.isInteger(menu?.guests) && menu.guests >= 1 && menu.guests <= 100 ? menu.guests : null
  return {
    name: text(menu?.name),
    note: text(menu?.note),
    guests,
    items: [...(items ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        n: item.position,
        course: COURSES.includes(item.course as string) ? item.course : null,
        name: text(item.recipe?.name),
        cover_url: item.coverUrl ?? null,
        prep_time_minutes: minutes(item.recipe?.prep_time_minutes),
        cook_time_minutes: minutes(item.recipe?.cook_time_minutes),
      })),
  }
}
