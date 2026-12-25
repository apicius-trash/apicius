// Menu links (docs/adr/0031): what the public menu page may show, and when a menu link works.
// Pure, no Deno or Supabase imports, so Vitest can run it. Recipes themselves go through publicRecipeView.
import { COURSES } from './courses.ts'
import { linkState, publicRecipeView, publicSwapEntries, type LinkRow, type LinkState } from './sharedRecipe.ts'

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

// A swap per menu recipe and the cook request (docs/adr/0033). The visitor's page applies the swap itself (the same
// code as the recipe page), so the answer only says which of the recipe's public options the menu chose.

/** Cook requests carry every recipe's steps, so a menu answers for at most this many. */
export const MAX_COOK_RECIPES = 30

/** The menu's chosen swap as a place in the list of options a visitor receives, or null for the recipe as written. */
export function chosenSwap(
  choice: { swap_id?: unknown; swap_mode?: unknown } | null | undefined,
  swapRows: unknown,
): { index: number; mode: 'all' | 'half' } | null {
  if (!choice || typeof choice.swap_id !== 'string' || !choice.swap_id) return null
  const index = publicSwapEntries(swapRows).findIndex((entry) => entry.row.id === choice.swap_id)
  if (index < 0) return null
  return { index, mode: choice.swap_mode === 'half' ? 'half' : 'all' }
}

export interface MenuRecipeInput {
  position: number
  course: string | null | undefined
  recipe: Record<string, any>
  ingredients: Record<string, any>[] | null | undefined
  swapRows: unknown
  choice: { swap_id?: unknown; swap_mode?: unknown; servings?: unknown } | null | undefined
  coverUrl?: string | null
}

/** A dish's own number of servings when it is a whole number from 1 to 100, else null. */
function dishServings(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100 ? value : null
}

/** One recipe of a menu for a visitor: its number on the menu, course, the public recipe, the chosen swap and the dish's own servings (null = the menu's). */
export function publicMenuRecipe(input: MenuRecipeInput) {
  return {
    n: input.position,
    course: COURSES.includes(input.course as string) ? input.course : null,
    recipe: publicRecipeView(input.recipe, input.ingredients, input.coverUrl ?? null, input.swapRows),
    swap: chosenSwap(input.choice, input.swapRows),
    servings: dishServings(input.choice?.servings),
  }
}

/** The answer to a cook request: the menu's name and guests, then its recipes in menu order. */
export function publicCookView(menu: Record<string, any>, recipes: ReturnType<typeof publicMenuRecipe>[] | null | undefined) {
  const { name, guests } = publicMenuView(menu, [])
  return {
    menu: { name, guests },
    recipes: [...(recipes ?? [])].sort((a, b) => a.n - b.n).slice(0, MAX_COOK_RECIPES),
  }
}
