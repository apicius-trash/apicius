// Ratings in tenths of a star, 1.0 to 5.0 (idea-decimal-ratings). Pure; no I/O. 0 means no rating yet.
import { describe, it, expect } from 'vitest'
import { isRating, tapStar, stepRating, starFill, ratingText } from '@/lib/rating'

describe('isRating', () => {
  it('accepts every tenth from 1 to 5', () => {
    for (let t = 10; t <= 50; t++) expect(isRating(t / 10)).toBe(true)
  })
  it('refuses anything outside 1 to 5, finer than a tenth, or not a number', () => {
    for (const bad of [0, 0.9, 5.1, 6, -1, 4.25, 4.33, NaN, Infinity, '4', null, undefined]) expect(isRating(bad)).toBe(false)
  })
})

describe('tapStar', () => {
  it('gives the whole number of the star', () => {
    expect(tapStar(0, 4)).toBe(4)
    expect(tapStar(2.7, 4)).toBe(4)
  })
  it('goes back to the whole number first, then clears', () => {
    expect(tapStar(4.3, 4)).toBe(4)
    expect(tapStar(4, 4)).toBe(0)
  })
})

describe('stepRating', () => {
  it('moves by a tenth without rounding noise', () => {
    expect(stepRating(4, 1)).toBe(4.1)
    expect(stepRating(4.2, 1)).toBe(4.3)
    expect(stepRating(4, -1)).toBe(3.9)
    let r = 1
    for (let i = 0; i < 40; i++) r = stepRating(r, 1)
    expect(r).toBe(5)
  })
  it('stops at 1 and at 5, and does nothing without a rating', () => {
    expect(stepRating(5, 1)).toBe(5)
    expect(stepRating(1, -1)).toBe(1)
    expect(stepRating(0, 1)).toBe(0)
  })
})

describe('starFill', () => {
  it('says how full each star is, from 0 to 1', () => {
    expect([1, 2, 3, 4, 5].map(n => starFill(4.3, n))).toEqual([1, 1, 1, 1, 0.3])
    expect([1, 2, 3, 4, 5].map(n => starFill(2, n))).toEqual([1, 1, 0, 0, 0])
    expect([1, 2, 3, 4, 5].map(n => starFill(0, n))).toEqual([0, 0, 0, 0, 0])
  })
})

describe('ratingText', () => {
  it('writes whole stars without a decimal', () => {
    expect(ratingText(1)).toBe('1 star')
    expect(ratingText(4)).toBe('4 stars')
    expect(ratingText(1.5)).toBe('1.5 stars')
    expect(ratingText(4.3)).toBe('4.3 stars')
  })
})
