// @vitest-environment node
// Menus (docs/adr/0031): what a menu link's public page may show, and when a menu link works.
import { describe, it, expect } from 'vitest'
import { publicMenuView, menuLinkState } from '../../supabase/functions/_shared/sharedMenu.ts'

const DAY = 86_400_000
const now = Date.parse('2026-12-20T10:00:00Z')
const iso = (ms) => new Date(ms).toISOString()

const menu = { id: 'menu-1', household_id: 'house-1', created_by: 'user-1', name: 'Christmas dinner', note: 'Bring wine', guests: 8 }
const item = (position, course, name, extra = {}) => ({
  position,
  course,
  coverUrl: `https://x.supabase.co/signed/${position}`,
  recipe: { id: `rec-${position}`, uploaded_by: 'user-9', name, prep_time_minutes: 10, cook_time_minutes: 20, servings: 4, steps: ['secret step'], ...extra },
})

describe('publicMenuView', () => {
  const view = publicMenuView(menu, [item(2, 'Mains', 'Roast'), item(1, 'Starters', 'Soup')])

  it('shows the name, note and guests', () => {
    expect(view.name).toBe('Christmas dinner')
    expect(view.note).toBe('Bring wine')
    expect(view.guests).toBe(8)
  })
  it('lists the recipes in position order, numbered by their position', () => {
    expect(view.items.map((i) => [i.n, i.course, i.name])).toEqual([[1, 'Starters', 'Soup'], [2, 'Mains', 'Roast']])
  })
  it('gives each card only a photo, name, course and times', () => {
    expect(Object.keys(view.items[0]).sort()).toEqual(['cook_time_minutes', 'course', 'cover_url', 'n', 'name', 'prep_time_minutes'])
    expect(view.items[0].cover_url).toBe('https://x.supabase.co/signed/1')
  })
  it('never holds an id, a household, a person or a recipe step', () => {
    const text = JSON.stringify(view)
    for (const secret of ['menu-1', 'house-1', 'user-1', 'user-9', 'rec-1', 'secret step']) expect(text).not.toContain(secret)
  })
  it('leaves out a course that is not on the list, and a missing note or cover', () => {
    const odd = publicMenuView({ ...menu, note: '  ' }, [{ ...item(1, 'Brunch', 'Eggs'), coverUrl: null }])
    expect(odd.items[0].course).toBeNull()
    expect(odd.items[0].cover_url).toBeNull()
    expect(odd.note).toBeNull()
  })
  it('gives no guest count outside 1 to 100', () => {
    expect(publicMenuView({ ...menu, guests: 0 }, []).guests).toBeNull()
    expect(publicMenuView({ ...menu, guests: 500 }, []).guests).toBeNull()
  })
  it('has an empty list for no recipes', () => {
    expect(publicMenuView(menu, []).items).toEqual([])
  })
})

describe('menuLinkState', () => {
  const link = { expires_at: iso(now + 5 * DAY), revoked_at: null }

  it('works while the link is active and at least one recipe can be shown', () => {
    expect(menuLinkState(link, 1, now)).toBe('ok')
  })
  it('is unavailable when there is no such link', () => {
    expect(menuLinkState(null, 3, now)).toBe('unavailable')
    expect(menuLinkState(undefined, 3, now)).toBe('unavailable')
  })
  it('reports a stopped or ended link before anything else', () => {
    expect(menuLinkState({ ...link, revoked_at: iso(now - DAY) }, 0, now)).toBe('revoked')
    expect(menuLinkState({ ...link, expires_at: iso(now - 1) }, 0, now)).toBe('expired')
  })
  it('is unavailable when no recipe on the menu can be shown any more', () => {
    expect(menuLinkState(link, 0, now)).toBe('unavailable')
  })
})
