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

/**
 * The name the link page shows for the person who shared (25 Dec 2026): the first word of their profile name, at most
 * 30 characters; null when there is none. Never the whole name.
 */
export function sharerFirstName(displayName: unknown): string | null {
  if (typeof displayName !== 'string') return null
  const first = displayName.trim().split(/\s+/)[0] ?? ''
  return first ? first.slice(0, 30) : null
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

// Saved swap options (docs/adr/0029): the same whitelist idea for what Gemini suggested. Only the fields the
// page needs to apply a swap; no ids, batches, positions or the person who asked. Malformed rows are dropped.
export const PUBLIC_SWAP_FAMILIES = [
  'to_vegetarian', 'to_meat', 'to_vegan', 'mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian',
] as const
export const MAX_PUBLIC_SWAPS_PER_FAMILY = 12
const PUBLIC_DIETS = ['meat', 'vegetarian', 'vegan']

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function publicAdd(value: any) {
  if (!value || typeof value !== 'object') return null
  const name = text(value.name, 120)
  if (!name) return null
  return {
    name,
    canonical_name: text(value.canonical_name, 120),
    quantity: amount(value.quantity),
    unit: text(value.unit, 20),
    preparation: text(value.preparation, 120),
    weight_g: amount(value.weight_g),
  }
}

function publicChange(value: any) {
  if (!value || typeof value !== 'object' || (value.kind !== 'portion' && value.kind !== 'shared')) return null
  const replaces = (Array.isArray(value.replaces) ? value.replaces : [])
    .map((r: unknown) => text(r, 120)).filter((r: string | null): r is string => r !== null)
  const add = publicAdd(value.add)
  const strict = publicAdd(value.add_strict)
  if (replaces.length === 0 && !add && !strict) return null
  return { kind: value.kind, replaces, add, ...(strict ? { add_strict: strict } : {}) }
}

/** The options a visitor receives, each with the saved row it came from (so a menu can say which one it chose). */
export function publicSwapEntries(rows: unknown): { row: Record<string, any>; option: Record<string, any> }[] {
  if (!Array.isArray(rows)) return []
  const sorted = rows
    .filter((row: any) => row && typeof row === 'object')
    .map((row: any, index: number) => ({ row, index }))
    .sort((a, b) => (Number(a.row.batch) || 0) - (Number(b.row.batch) || 0)
      || (Number(a.row.position) || 0) - (Number(b.row.position) || 0) || a.index - b.index)
  const perFamily: Record<string, number> = {}
  const out: { row: Record<string, any>; option: Record<string, any> }[] = []
  for (const { row } of sorted) {
    if (!(PUBLIC_SWAP_FAMILIES as readonly string[]).includes(row.direction)) continue
    const title = text(row.title, 80)
    if (!title || !Array.isArray(row.changes)) continue
    const changes = row.changes.map(publicChange).filter((c: unknown) => c !== null)
    if (changes.length === 0) continue
    if ((perFamily[row.direction] ?? 0) >= MAX_PUBLIC_SWAPS_PER_FAMILY) continue
    perFamily[row.direction] = (perFamily[row.direction] ?? 0) + 1
    out.push({
      row,
      option: {
        direction: row.direction,
        title,
        summary: text(row.summary, 300),
        changes,
        steps_all: texts(row.steps_all),
        steps_half: texts(row.steps_half),
      },
    })
  }
  return out
}

export function publicSwapOptions(rows: unknown): Record<string, any>[] {
  return publicSwapEntries(rows).map((entry) => entry.option)
}

/** The dish's history (docs/adr/0039): public Wikipedia-based text, only its four known parts. */
function publicDishHistory(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object') return null
  const { dish, text, title, url } = raw as Record<string, unknown>
  if (![dish, text, title, url].every((part) => typeof part === 'string' && part)) return null
  return { dish, text, title, url } as Record<string, string>
}

// The only thing the public page ever receives. A whitelist: new recipe columns stay private
// until they are added here on purpose. No ids, files, uploader or any other person.
export function publicRecipeView(
  recipe: Record<string, any>,
  ingredients: Record<string, any>[] | null | undefined,
  coverUrl: string | null | undefined,
  swaps?: unknown,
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
      // Only an amount guessed from a video is marked (ADR 0036).
      amount_estimated: row.amount_estimated === true,
    }))

  const nutrition: Record<string, unknown> = {}
  for (const key of NUTRITION_KEYS) nutrition[key] = orNull(recipe[key])
  nutrition.estimated = texts(recipe.nutrition_estimated)

  return {
    name: orNull(recipe.name),
    // The title as the source wrote it, when not in English; cleaned by parse-recipe like the name.
    original_name: orNull(recipe.original_name),
    original_name_romanized: orNull(recipe.original_name_romanized),
    dish_history: publicDishHistory(recipe.dish_history),
    source_name: orNull(recipe.source_name),
    // A video recipe's creator, a plain name or handle (ADR 0036).
    video_creator: recipe.from_video ? orNull(recipe.video_creator) : null,
    cover_url: coverUrl ?? null,
    prep_time_minutes: orNull(recipe.prep_time_minutes),
    cook_time_minutes: orNull(recipe.cook_time_minutes),
    servings: orNull(recipe.servings),
    difficulty: orNull(recipe.difficulty),
    cuisine: orNull(recipe.cuisine),
    protein_source: orNull(recipe.protein_source),
    diet: PUBLIC_DIETS.includes(recipe.diet) ? recipe.diet : null,
    tags: texts(recipe.tags),
    steps: texts(recipe.steps),
    ingredients: ordered,
    nutrition,
    swaps: publicSwapOptions(swaps),
  }
}

// Public functions (no login) ---------------------------------------------------------------

// Per address: 60 link views a minute, 5 join requests an hour. Counted by public.hit_rate_limit.
export const RATE_LIMITS = {
  view: { max: 60, seconds: 60 },
  // The Vercel function that fills in a link's chat preview (docs/adr/0032) reads links for everyone who shares
  // one, and all of its calls come from Vercel's addresses, so it gets a higher limit of its own.
  preview: { max: 600, seconds: 60 },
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

/** Which rate limit a read of a link counts against: 'preview' only when the caller says so (docs/adr/0032). */
export function viewPurpose(value: unknown): 'view' | 'preview' {
  return value === 'preview' ? 'preview' : 'view'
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
