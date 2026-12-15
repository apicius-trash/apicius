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
      weight_g: orNull(row.weight_g),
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

// Public functions (no login) ---------------------------------------------------------------

// Per address: 60 link views a minute, 5 join requests an hour. Counted by public.hit_rate_limit.
export const RATE_LIMITS = {
  view: { max: 60, seconds: 60 },
  join: { max: 5, seconds: 3600 },
} as const

export const PUBLIC_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
} as const

export function clientAddress(headers: { get(name: string): string | null }): string {
  const cf = headers.get('cf-connecting-ip')?.trim()
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return (cf || forwarded || 'unknown').slice(0, 64)
}

export function rateKey(purpose: keyof typeof RATE_LIMITS, address: string): string {
  return `${purpose}:${address}`
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseJoinBody(body: unknown): { token: string; email: string } | null {
  if (!body || typeof body !== 'object') return null
  const { token, email } = body as Record<string, unknown>
  if (!isLinkToken(token) || typeof email !== 'string') return null
  const address = email.trim().toLowerCase()
  if (address.length > 254 || !EMAIL.test(address)) return null
  return { token, email: address }
}
