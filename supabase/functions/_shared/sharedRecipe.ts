// Share links (docs/adr/0020): pure rules shared by the public Edge Functions and the tests.
// No Deno or Supabase imports here, so Vitest can run it.

export const LINK_DAYS = 30
export const LINK_DAILY_LIMIT = 20

// What the join form says whatever happened, so nobody can use it to find out who has an account.
export const JOIN_REPLY = 'If that address can be invited, an invitation email is on its way. Check your inbox in a few minutes.'

const TOKEN = /^[0-9a-f]{64}$/

export function isLinkToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN.test(value)
}

export function linkUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/r/${token}`
}

export type LinkState = 'ok' | 'revoked' | 'expired' | 'unavailable'

export interface LinkRow { expires_at: string; revoked_at: string | null }
export interface LinkedRecipe { status: string; owner_suspended: boolean }

// Whether a link still works. Revoked and expired are reported before problems with the recipe.
export function linkState(link: LinkRow | null | undefined, recipe: LinkedRecipe | null | undefined, now: number): LinkState {
  if (!link) return 'unavailable'
  if (link.revoked_at) return 'revoked'
  const expires = Date.parse(link.expires_at)
  if (!(expires > now)) return 'expired'
  if (!recipe || recipe.status !== 'ready' || recipe.owner_suspended) return 'unavailable'
  return 'ok'
}

export function daysLeft(expiresAt: string, now: number): number {
  const expires = Date.parse(expiresAt)
  if (!(expires > now)) return 0
  return Math.ceil((expires - now) / 86_400_000)
}

const NUTRITION_KEYS = [
  'calories_kcal', 'fat_g', 'saturated_fat_g', 'carbs_g', 'sugar_g', 'fibre_g', 'protein_g', 'salt_g',
] as const

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function orNull<T>(value: T | undefined): T | null {
  return value === undefined ? null : value
}

// The only thing the public page ever receives. A whitelist: new recipe columns stay private
// until they are added here on purpose. No ids, files, uploader or any other person.
export function publicRecipeView(
  recipe: Record<string, any>,
  ingredients: Record<string, any>[] | null | undefined,
  coverUrl: string | null | undefined,
) {
  const ordered = (ingredients ?? [])
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const x = a.row.display_order ?? Infinity
      const y = b.row.display_order ?? Infinity
      return x === y ? a.index - b.index : x - y
    })
    .map(({ row }) => ({
      name: orNull(row.name),
      quantity: orNull(row.quantity),
      unit: orNull(row.unit),
      preparation: orNull(row.preparation),
    }))

  const nutrition: Record<string, unknown> = {}
  for (const key of NUTRITION_KEYS) nutrition[key] = orNull(recipe[key])
  nutrition.estimated = texts(recipe.nutrition_estimated)

  return {
    name: orNull(recipe.name),
    source_name: orNull(recipe.source_name),
    cover_url: coverUrl ?? null,
    prep_time_minutes: orNull(recipe.prep_time_minutes),
    cook_time_minutes: orNull(recipe.cook_time_minutes),
    servings: orNull(recipe.servings),
    difficulty: orNull(recipe.difficulty),
    cuisine: orNull(recipe.cuisine),
    tags: texts(recipe.tags),
    steps: texts(recipe.steps),
    ingredients: ordered,
    nutrition,
  }
}
