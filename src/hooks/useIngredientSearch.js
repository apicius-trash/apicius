import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { rankPlan } from '@/lib/ingredientRank'

const MAX_SUGGESTIONS = 8

/**
 * Typeahead suggestions for the ingredient search box.
 * Queries real, stored ingredient values (not free text) so the dropdown
 * only ever offers things that actually exist in the catalogue.
 */
export function useIngredientSuggestions(query) {
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const term = (query ?? '').trim()

    if (term.length < 2) {
      setSuggestions([])
      setLoading(false)
      return
    }

    setLoading(true)
    let cancelled = false

    const timer = setTimeout(async () => {
      const { data, error } = await supabase
        .from('ingredients')
        .select('canonical_name, name')
        .or(`canonical_name.ilike.%${term}%,name.ilike.%${term}%`)
        .limit(100)

      if (cancelled) return

      if (error || !data) {
        setSuggestions([])
        setLoading(false)
        return
      }

      const unique = [...new Set(
        data.map(row => row.canonical_name ?? row.name).filter(Boolean)
      )].sort((a, b) => a.localeCompare(b))

      setSuggestions(unique.slice(0, MAX_SUGGESTIONS))
      setLoading(false)
    }, 250)

    return () => { cancelled = true; clearTimeout(timer) }
  }, [query])

  return { suggestions, loading }
}

/** All rows of a query, a page at a time (the server returns at most 1000 rows per request). */
async function fetchAllRows(makeQuery, pages = 6) {
  const out = []
  for (let page = 0; page < pages; page++) {
    const { data, error } = await makeQuery().range(page * 1000, page * 1000 + 999)
    if (error || !data) return { data: null, error: error ?? new Error('no data') }
    out.push(...data)
    if (data.length < 1000) break
  }
  return { data: out, error: null }
}

/**
 * Given a list of selected ingredient chips, finds recipes keyed by recipe id.
 * mode 'all' (default): recipes that contain EVERY chip (AND match).
 * mode 'have' (25 Dec 2026): the chips are what I have; recipes using ANY chip, ranked by fewest missing
 * ingredients (src/lib/ingredientRank.js); pantryKeys are the household's "always at home" ingredients; proteins limits
 * the recipes to those using one of them and useUp breaks ties (pantry planner, docs/adr/0037).
 * Returns { matches, ranks, loading }; ranks is a Map(recipe id → { missing, missingCount, useUpUsed, position }) in 'have' mode, else null.
 */
export function useIngredientFilter(selected, { mode = 'all', pantryKeys = [], proteins = [], useUp = [] } = {}) {
  const [matches, setMatches] = useState(null)
  const [ranks, setRanks] = useState(null)
  const [loading, setLoading] = useState(false)
  const key = `${mode}|${selected.join('|')}|${mode === 'have' ? `${pantryKeys.join('|')}|${proteins.join('|')}|${useUp.join('|')}` : ''}`

  useEffect(() => {
    if (selected.length === 0) {
      setMatches(null)
      setRanks(null)
      setLoading(false)
      return
    }

    setLoading(true)
    let cancelled = false

    ;(async () => {
      const orParts = selected.flatMap(term => [
        `canonical_name.ilike.%${term}%`,
        `name.ilike.%${term}%`,
      ])

      const { data, error } = await fetchAllRows(
        () => supabase.from('ingredients').select('recipe_id, canonical_name, name').or(orParts.join(',')).order('id'),
        mode === 'have' ? 6 : 1,
      )

      if (cancelled) return

      if (error || !data) {
        setMatches(null)
        setRanks(null)
        setLoading(false)
        return
      }

      // Group ingredient rows by recipe, tracking which selected chips
      // each recipe has at least one ingredient matching.
      const recipeChipSets = new Map()
      for (const row of data) {
        const matchedChips = selected.filter(term => {
          const t = term.toLowerCase()
          return (
            (row.canonical_name ?? '').toLowerCase().includes(t) ||
            (row.name ?? '').toLowerCase().includes(t)
          )
        })
        if (matchedChips.length === 0) continue
        const existing = recipeChipSets.get(row.recipe_id) ?? new Set()
        matchedChips.forEach(c => existing.add(c))
        recipeChipSets.set(row.recipe_id, existing)
      }

      if (mode === 'have') {
        // Every ingredient of each recipe that uses at least one chip, to see what is missing.
        const ids = [...recipeChipSets.keys()]
        const rows = []
        for (let i = 0; i < ids.length; i += 40) {
          const { data: part, error: partError } = await fetchAllRows(
            () => supabase.from('ingredients').select('recipe_id, canonical_name, name').in('recipe_id', ids.slice(i, i + 40)).order('id'),
            2,
          )
          if (cancelled) return
          if (partError || !part) { setMatches(null); setRanks(null); setLoading(false); return }
          rows.push(...part)
        }
        const ranked = rankPlan(rows, selected, { pantryKeys, proteins, useUp })
        setMatches(new Map(ranked.map(r => [r.recipe_id, r.have])))
        setRanks(new Map(ranked.map((r, position) => [r.recipe_id, { missing: r.missing, missingCount: r.missingCount, useUpUsed: r.useUpUsed, position }])))
        setLoading(false)
        return
      }

      // AND match: keep only recipes that matched every selected chip.
      const result = new Map()
      for (const [recipeId, chipSet] of recipeChipSets) {
        if (chipSet.size === selected.length) {
          result.set(recipeId, [...chipSet])
        }
      }

      setMatches(result)
      setRanks(null)
      setLoading(false)
    })()

    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { matches, ranks, loading }
}
