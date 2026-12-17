// Menus screens (docs/adr/0031): wording and small rules for the Menus page. Pure; tested in src/tests/menuUi.test.js.
import { filterByText } from '@/lib/recipeSearch'

/** The address people open for a menu link: the app address, /m/ and the token. */
export function menuLinkAddress(origin, token) {
  return `${String(origin ?? '').replace(/\/+$/, '')}/m/${token}`
}

const MENU_ERRORS = {
  menu_limit: 'Your household can have 20 menus. Delete one first.',
  link_limit: 'You can make 20 links a day. Try again tomorrow.',
  empty_menu: 'Add a recipe to the menu first, then make the link.',
  not_ready: 'One of the recipes is not ready yet. Remove it or try again later.',
  invalid_name: 'Give the menu a name (up to 80 characters).',
  invalid_note: 'Keep the note under 500 characters.',
  invalid_guests: 'Guests: a whole number from 1 to 100.',
  invalid_items: 'The recipes on this menu could not be saved. Check the list and try again.',
  not_in_household: 'Your household is not loaded yet. Try again.',
  not_found: 'This menu no longer exists.',
}

/** A message for an error from save_menu, create_menu_link or revoke_menu_link (the message holds the code). */
export function menuErrorMessage(raw) {
  const text = typeof raw === 'string' ? raw : ''
  const code = Object.keys(MENU_ERRORS).find(c => new RegExp(`\\b${c}\\b`).test(text))
  return code ? MENU_ERRORS[code] : 'Something went wrong. Try again.'
}

/** "6 recipes · serves 8" for a menu card. */
export function menuSubtitle(count, guests) {
  const recipes = count > 0 ? `${count} ${count === 1 ? 'recipe' : 'recipes'}` : 'No recipes yet'
  return `${recipes} · serves ${guests}`
}

/** menuPicks() split by what the shopping list already holds: { add, alreadyCount }. */
export function splitMenuPicks(picks, selectedIds) {
  const have = new Set(selectedIds ?? [])
  const add = (picks ?? []).filter(p => !have.has(p.recipe_id))
  return { add, alreadyCount: (picks ?? []).length - add.length }
}

/** The recipes that can still be added to the menu, matching the typed words. */
export function pickableRecipes(recipes, entries, query) {
  const onMenu = new Set((entries ?? []).map(e => e.recipe_id))
  return filterByText((recipes ?? []).filter(r => !onMenu.has(r.id)), query)
}
