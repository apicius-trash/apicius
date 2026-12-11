import { describe, it, expect } from 'vitest'
import { nextRequestToShow } from '@/lib/friendPrompt'

const ann = { id: 'a', display_name: 'Ann', created_at: '2026-12-01T10:00:00Z' }
const bob = { id: 'b', display_name: 'Bob', created_at: '2026-12-02T10:00:00Z' }
const cy = { id: 'c', display_name: 'Cy', created_at: '2026-12-03T10:00:00Z' }

describe('nextRequestToShow', () => {
  it('shows nothing when no request is waiting', () => {
    expect(nextRequestToShow([], new Set())).toBeNull()
    expect(nextRequestToShow(null, new Set())).toBeNull()
  })

  it('shows the oldest waiting request first', () => {
    expect(nextRequestToShow([cy, ann, bob], new Set())).toEqual(ann)
  })

  it('skips requests the person said "Not now" to', () => {
    expect(nextRequestToShow([ann, bob, cy], new Set(['a']))).toEqual(bob)
    expect(nextRequestToShow([ann, bob, cy], new Set(['a', 'b']))).toEqual(cy)
  })

  it('shows nothing once every request was put off', () => {
    expect(nextRequestToShow([ann, bob], new Set(['a', 'b']))).toBeNull()
  })

  it('works without a dismissed set', () => {
    expect(nextRequestToShow([bob, ann])).toEqual(ann)
  })

  it('does not change the list it was given', () => {
    const list = [cy, ann, bob]
    nextRequestToShow(list, new Set())
    expect(list).toEqual([cy, ann, bob])
  })
})
