// Searching the Recipes tab by recipe name and course (idea-recipe-search, 15 Dec 2026).
// One typed phrase: every word must appear in the recipe's name or course, partial words ok.
import { describe, it, expect } from 'vitest'
import { normalizeSearchText, searchWords, matchesRecipeText, filterByText } from '@/lib/recipeSearch'

const poblanos = { id: 'a', name: "Pork Chili 'n' Cheese Stuffed Poblanos", course: 'Mains' }
const brownies = { id: 'b', name: 'Fudgy Brownies', course: 'Desserts' }
const soup = { id: 'c', name: 'Jalapeño Corn Soup', course: 'Soups' }
const unsorted = { id: 'd', name: 'Mystery Dish', course: null }
const all = [poblanos, brownies, soup, unsorted]

describe('normalizeSearchText', () => {
  it('lowercases, drops accents and apostrophes, and squeezes spaces', () => {
    expect(normalizeSearchText("  Jalapeño   'N' Cheese ")).toBe('jalapeno n cheese')
    expect(normalizeSearchText('Crème Brûlée')).toBe('creme brulee')
    expect(normalizeSearchText('Mom’s Pie')).toBe('moms pie')
  })

  it('gives an empty string for anything but text', () => {
    for (const value of [null, undefined, 5, {}]) expect(normalizeSearchText(value)).toBe('')
  })
})

describe('searchWords', () => {
  it('splits a phrase into normalized words', () => {
    expect(searchWords('  Stuff   POBL ')).toEqual(['stuff', 'pobl'])
  })
  it('is empty for blank input', () => {
    expect(searchWords('')).toEqual([])
    expect(searchWords('   ')).toEqual([])
    expect(searchWords(null)).toEqual([])
  })
})

describe('matchesRecipeText', () => {
  it('matches part of the name, in any letter case', () => {
    expect(matchesRecipeText(poblanos, 'poblano')).toBe(true)
    expect(matchesRecipeText(poblanos, 'STUFFED')).toBe(true)
    expect(matchesRecipeText(poblanos, 'obla')).toBe(true)
  })

  it('needs every word, in any order, partial words ok', () => {
    expect(matchesRecipeText(poblanos, 'stuff pobl')).toBe(true)
    expect(matchesRecipeText(poblanos, 'pobl stuff')).toBe(true)
    expect(matchesRecipeText(poblanos, 'stuffed chicken')).toBe(false)
  })

  it('matches the course, so "dessert" finds Desserts and "soup" finds Soups', () => {
    expect(matchesRecipeText(brownies, 'dessert')).toBe(true)
    expect(matchesRecipeText(soup, 'soup')).toBe(true)
    expect(matchesRecipeText(poblanos, 'mains')).toBe(true)
  })

  it('mixes name and course words: "brownies dessert"', () => {
    expect(matchesRecipeText(brownies, 'brownies dessert')).toBe(true)
    expect(matchesRecipeText(brownies, 'brownies soup')).toBe(false)
  })

  it('ignores accents and apostrophes on both sides', () => {
    expect(matchesRecipeText(soup, 'jalapeno')).toBe(true)
    expect(matchesRecipeText(soup, 'jalapeño')).toBe(true)
    expect(matchesRecipeText(poblanos, "chili n cheese")).toBe(true)
    expect(matchesRecipeText(poblanos, "chili 'n' cheese")).toBe(true)
  })

  it('does not match words that are not there', () => {
    expect(matchesRecipeText(brownies, 'chicken')).toBe(false)
  })

  it('a recipe with no course matches on its name only', () => {
    expect(matchesRecipeText(unsorted, 'mystery')).toBe(true)
    expect(matchesRecipeText(unsorted, 'mains')).toBe(false)
  })

  it('a blank phrase matches everything', () => {
    expect(matchesRecipeText(brownies, '')).toBe(true)
    expect(matchesRecipeText(brownies, '   ')).toBe(true)
    expect(matchesRecipeText(brownies, null)).toBe(true)
  })

  it('matches the original name too, in any script, with or without accents (idea-original-name)', () => {
    const bibimbap = { id: 'e', name: 'Beef and Rice Bowl', original_name: '소고기 비빔밥', course: 'Mains' }
    const mole = { id: 'f', name: 'Chicken in Chili Chocolate Sauce', original_name: 'Pollo en mole de jalapeño' }
    expect(matchesRecipeText(bibimbap, '비빔밥')).toBe(true)
    expect(matchesRecipeText(bibimbap, 'rice 소고기')).toBe(true)
    expect(matchesRecipeText(mole, 'POLLO jalapeno')).toBe(true)
    expect(matchesRecipeText(mole, 'carne')).toBe(false)
    expect(matchesRecipeText({ ...mole, original_name: null }, 'pollo')).toBe(false)
  })

  it('matches how the original name sounds (idea-romanized-names)', () => {
    const curry = { id: 'g', name: 'Jungle Curry', original_name: 'แกงป่า', original_name_romanized: 'kaeng pa' }
    expect(matchesRecipeText(curry, 'kaeng pa')).toBe(true)
    expect(matchesRecipeText({ ...curry, original_name_romanized: null }, 'kaeng')).toBe(false)
  })

  it('copes with a recipe that has no name', () => {
    expect(matchesRecipeText({ id: 'x' }, 'soup')).toBe(false)
    expect(matchesRecipeText({ id: 'x', name: null, course: 'Soups' }, 'soup')).toBe(true)
  })
})

describe('filterByText', () => {
  it('keeps the matching recipes in their order', () => {
    expect(filterByText(all, 's').map(r => r.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterByText(all, 'soup').map(r => r.id)).toEqual(['c'])
    expect(filterByText(all, 'dessert brown').map(r => r.id)).toEqual(['b'])
  })

  it('gives the same list back for a blank phrase, and an empty one when nothing matches', () => {
    expect(filterByText(all, '')).toBe(all)
    expect(filterByText(all, '  ')).toBe(all)
    expect(filterByText(all, 'zzz')).toEqual([])
  })

  it('never changes the list it is given', () => {
    const copy = [...all]
    filterByText(all, 'soup')
    expect(all).toEqual(copy)
  })
})
