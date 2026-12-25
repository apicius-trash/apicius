import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { menuErrorMessage } from '@/lib/menuUi'
import { menuItems } from '@/lib/menuSwaps'
import { cookRecipe, swapNote } from '@/lib/cookPage'

// Menus (docs/adr/0031). RLS lets household members read their menus; saving goes through save_menu()
// and links through create_menu_link() / revoke_menu_link().

/** The household's menus: [{ id, name, guests, updated_at, count }], newest first. */
export function useMenuList() {
  const [menus, setMenus] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('menus')
      .select('id, name, guests, updated_at, menu_recipes(count)').order('updated_at', { ascending: false })
    if (e) { setError('Could not load your menus. Try again.'); setLoading(false); return }
    setMenus((data ?? []).map(m => ({ ...m, count: m.menu_recipes?.[0]?.count ?? 0 })))
    setError(null)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  return { menus, loading, error, reload: load }
}

/** One menu with its entries and the recipes on it. `id` null = a new menu. */
export function useMenu(id) {
  const [menu, setMenu] = useState(null) // { name, note, guests }
  const [entries, setEntries] = useState([]) // [{ recipe_id, course, position, swap_id, swap_mode }]
  const [recipes, setRecipes] = useState({}) // recipe_id → recipe
  const [loading, setLoading] = useState(!!id)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      const { data: m, error: e1 } = await supabase.from('menus').select('name, note, guests').eq('id', id).maybeSingle()
      const { data: rows, error: e2 } = await supabase.from('menu_recipes')
        .select('recipe_id, course, position, swap_id, swap_mode, servings').eq('menu_id', id).order('position')
      if (cancelled) return
      if (e1 || e2) { setError('Could not load this menu. Try again.'); setLoading(false); return }
      if (!m) { setError('This menu no longer exists.'); setLoading(false); return }
      const ids = (rows ?? []).map(r => r.recipe_id)
      const { data: recs } = ids.length
        ? await supabase.from('recipes').select('id, name, course, servings, status, diet, protein_source, cover_path').in('id', ids)
        : { data: [] }
      if (cancelled) return
      setMenu(m)
      setEntries(rows ?? [])
      setRecipes(Object.fromEntries((recs ?? []).map(r => [r.id, r])))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id])

  return { menu, entries, setEntries, recipes, setRecipes, loading, error }
}

/** Photo links for the recipes' covers, { [cover_path]: signed link }. Fills in as the links arrive. */
export function useCoverUrls(recipes) {
  const key = [...new Set(Object.values(recipes ?? {}).map(r => r?.cover_path).filter(Boolean))].sort().join('|')
  const [urls, setUrls] = useState({})
  useEffect(() => {
    if (!key) return undefined
    let cancelled = false
    supabase.storage.from('recipe-pdfs').createSignedUrls(key.split('|'), 3600).then(({ data }) => {
      if (cancelled) return
      const next = {}
      for (const entry of data ?? []) if (entry.signedUrl) next[entry.path] = entry.signedUrl
      setUrls(prev => ({ ...prev, ...next }))
    })
    return () => { cancelled = true }
  }, [key])
  return urls
}

/** The saved swap options of these recipes, { [recipe_id]: [row] } (docs/adr/0033). Empty until loaded. */
export function useMenuSwaps(recipeIds) {
  const key = [...new Set((recipeIds ?? []).filter(Boolean))].sort().join(',')
  const [byRecipe, setByRecipe] = useState({})
  useEffect(() => {
    if (!key) { setByRecipe({}); return undefined }
    let cancelled = false
    supabase.from('recipe_swaps').select('id, recipe_id, direction, batch, position, title').in('recipe_id', key.split(','))
      .then(({ data }) => {
        if (cancelled) return
        const grouped = {}
        for (const row of data ?? []) (grouped[row.recipe_id] ??= []).push(row)
        setByRecipe(grouped)
      })
    return () => { cancelled = true }
  }, [key])
  return byRecipe
}

/** Every recipe I can open that is ready, by name, for the picker. Loaded when `enabled` turns true. */
export function usePickerRecipes(enabled) {
  const [recipes, setRecipes] = useState(null)
  useEffect(() => {
    if (!enabled || recipes) return
    let cancelled = false
    supabase.from('recipes').select('id, name, course, servings, status, diet, protein_source, cover_path').eq('status', 'ready').order('name').limit(2000)
      .then(({ data }) => { if (!cancelled) setRecipes(data ?? []) })
    return () => { cancelled = true }
  }, [enabled, recipes])
  return recipes
}

/** → { id } or { message }. */
export async function saveMenu({ id, name, note, guests, entries }) {
  const items = menuItems(entries)
  const { data, error } = await supabase.rpc('save_menu', {
    p_menu: id ?? null, p_name: name, p_note: note, p_guests: guests, p_items: items,
  })
  if (error) return { message: menuErrorMessage(error.message) }
  return { id: data }
}

/** → null on success, or a message. */
export async function deleteMenu(id) {
  const { error } = await supabase.from('menus').delete().eq('id', id)
  return error ? 'Could not delete the menu. Try again.' : null
}

// The active link for a menu (one per menu, any household member can make or stop it).
export function useMenuLink(menuId) {
  const [link, setLink] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    supabase.from('menu_links').select('token, expires_at')
      .eq('menu_id', menuId).is('revoked_at', null).gt('expires_at', new Date().toISOString())
      .maybeSingle()
      .then(({ data }) => { if (!cancelled) { setLink(data ?? null); setLoading(false) } })
    return () => { cancelled = true }
  }, [menuId])

  /** → null on success, or a message to show. */
  const create = useCallback(async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('create_menu_link', { p_menu: menuId })
    setBusy(false)
    if (error) return menuErrorMessage(error.message)
    setLink({ token: data.token, expires_at: data.expires_at })
    return null
  }, [menuId])

  const revoke = useCallback(async () => {
    setBusy(true)
    const { error } = await supabase.rpc('revoke_menu_link', { p_menu: menuId })
    setBusy(false)
    if (error) return menuErrorMessage(error.message)
    setLink(null)
    return null
  }, [menuId])

  return { link, loading, busy, create, revoke }
}

/**
 * Everything the cook page of a menu needs (docs/adr/0033): the menu, and each recipe I can open in menu order with its
 * swap applied. → { menu, recipes, loading, error }; a recipe I can no longer open is left out.
 */
export function useMenuCook(id) {
  const [state, setState] = useState({ menu: null, recipes: [], loading: true, error: null })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const fail = (error) => { if (!cancelled) setState({ menu: null, recipes: [], loading: false, error }) }
      const { data: menu, error: e1 } = await supabase.from('menus').select('name, guests').eq('id', id).maybeSingle()
      const { data: entries, error: e2 } = await supabase.from('menu_recipes')
        .select('recipe_id, course, position, swap_id, swap_mode, servings').eq('menu_id', id).order('position')
      if (e1 || e2) return fail('Could not load this menu. Try again.')
      if (!menu) return fail('This menu no longer exists.')
      const ids = (entries ?? []).map(e => e.recipe_id)
      const swapIds = (entries ?? []).map(e => e.swap_id).filter(Boolean)
      const none = Promise.resolve({ data: [] })
      const [recipes, ingredients, swaps] = await Promise.all([
        ids.length ? supabase.from('recipes').select('*').in('id', ids) : none,
        ids.length ? supabase.from('ingredients')
          .select('recipe_id, name, canonical_name, quantity, unit, preparation, display_order, weight_g').in('recipe_id', ids) : none,
        swapIds.length ? supabase.from('recipe_swaps').select('*').in('id', swapIds) : none,
      ])
      if (recipes.error || ingredients.error || swaps.error) return fail('Could not load this menu. Try again.')
      const recipeById = new Map((recipes.data ?? []).map(r => [r.id, r]))
      const swapById = new Map((swaps.data ?? []).map(s => [s.id, s]))
      const cooked = (entries ?? []).flatMap(e => {
        const recipe = recipeById.get(e.recipe_id)
        if (!recipe || recipe.status !== 'ready') return []
        const swap = e.swap_id ? swapById.get(e.swap_id) ?? null : null
        const mode = swap ? e.swap_mode : null
        const rows = (ingredients.data ?? []).filter(i => i.recipe_id === recipe.id)
          .sort((a, b) => (a.display_order ?? 1e9) - (b.display_order ?? 1e9))
        return [{
          ...cookRecipe({ recipe: { ...recipe, course: e.course ?? recipe.course }, ingredients: rows, swap, mode, menuServings: e.servings ?? null }),
          note: swapNote(swap, mode, recipe),
        }]
      })
      if (!cancelled) setState({ menu, recipes: cooked, loading: false, error: null })
    })()
    return () => { cancelled = true }
  }, [id])

  return state
}
