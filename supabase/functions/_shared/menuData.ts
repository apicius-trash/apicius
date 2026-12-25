// Reading a menu's recipes for the public menu functions (docs/adr/0031). Service role only, inside Edge Functions.
// `admin` is the service-role Supabase client; it is typed loosely here so the file needs no import.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface VisibleEntry {
  position: number
  course: string | null
  swap_id: string | null
  swap_mode: string | null
  servings: number | null
  recipe: Record<string, any>
}

/** The menu's entries whose recipe can be shown: ready, owner not suspended. In menu order. */
export async function visibleMenuEntries(admin: any, menuId: string): Promise<VisibleEntry[]> {
  const { data: entries } = await admin.from('menu_recipes')
    .select('recipe_id, course, position, swap_id, swap_mode, servings').eq('menu_id', menuId).order('position')
  if (!entries || entries.length === 0) return []
  const { data: recipes } = await admin.from('recipes').select('*').in('id', entries.map((e: any) => e.recipe_id))
  const rows: Record<string, any>[] = recipes ?? []
  const owners = [...new Set(rows.map((r) => r.uploaded_by))]
  const { data: suspended } = owners.length > 0
    ? await admin.from('suspensions').select('user_id').in('user_id', owners)
    : { data: [] }
  const suspendedIds = new Set((suspended ?? []).map((s: any) => s.user_id))
  const byId = new Map(rows.map((r) => [r.id, r]))
  return entries.flatMap((e: any) => {
    const recipe = byId.get(e.recipe_id)
    return recipe && recipe.status === 'ready' && !suspendedIds.has(recipe.uploaded_by)
      ? [{ position: e.position, course: e.course ?? null, swap_id: e.swap_id ?? null, swap_mode: e.swap_mode ?? null, servings: e.servings ?? null, recipe }]
      : []
  })
}

/**
 * One-hour signed links for these recipes' covers, by recipe id (null when there is none). An edited copy has no
 * cover of its own and shows the cover of the recipe it was copied from.
 */
export async function coverUrls(admin: any, recipes: Record<string, any>[]): Promise<Map<string, string | null>> {
  const paths = new Map<string, string | null>()
  const needOriginal = recipes.filter((r) => !r.cover_path && r.copied_from)
  const originals = new Map<string, string | null>()
  if (needOriginal.length > 0) {
    const { data } = await admin.from('recipes').select('id, cover_path')
      .in('id', [...new Set(needOriginal.map((r) => r.copied_from))])
    for (const row of data ?? []) originals.set(row.id, row.cover_path ?? null)
  }
  for (const r of recipes) paths.set(r.id, r.cover_path ?? (r.copied_from ? originals.get(r.copied_from) ?? null : null))

  const wanted = [...new Set([...paths.values()].filter((p): p is string => !!p))]
  const signedByPath = new Map<string, string>()
  if (wanted.length > 0) {
    const { data } = await admin.storage.from('recipe-pdfs').createSignedUrls(wanted, 3600)
    for (const item of data ?? []) if (item?.signedUrl && item.path) signedByPath.set(item.path, item.signedUrl)
  }
  const result = new Map<string, string | null>()
  for (const r of recipes) {
    const path = paths.get(r.id)
    result.set(r.id, path ? signedByPath.get(path) ?? null : null)
  }
  return result
}
