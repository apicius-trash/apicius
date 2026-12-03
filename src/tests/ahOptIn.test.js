import { describe, it, expect } from 'vitest'
import { ahSwitchView, sendSwitchView } from '../lib/ahOptIn'

describe('ahSwitchView (Albert Heijn on/off for the household)', () => {
  it('lets the owner switch AH on, after confirming', () => {
    expect(ahSwitchView({ role: 'owner', ahEnabled: false })).toEqual({ show: 'switch_on', needsConfirm: true })
  })
  it('lets the owner switch AH off again', () => {
    expect(ahSwitchView({ role: 'owner', ahEnabled: true })).toEqual({ show: 'switch_off', needsConfirm: false })
  })
  it('tells other members to ask the owner, and shows them nothing to change once it is on', () => {
    expect(ahSwitchView({ role: 'member', ahEnabled: false })).toEqual({ show: 'ask_owner', needsConfirm: false })
    expect(ahSwitchView({ role: 'member', ahEnabled: true })).toEqual({ show: 'nothing', needsConfirm: false })
  })
  it('shows nothing while the household is still loading', () => {
    expect(ahSwitchView(null)).toEqual({ show: 'nothing', needsConfirm: false })
    expect(ahSwitchView({ role: null, ahEnabled: false })).toEqual({ show: 'nothing', needsConfirm: false })
  })
})

describe('sendSwitchView (sending to the AH list)', () => {
  const owner = { role: 'owner', ahEnabled: true, sendEnabled: false, firstPreviewAt: '2026-12-03T06:00:00Z' }
  it('lets the owner turn sending on once a preview has been opened', () => {
    expect(sendSwitchView(owner)).toBe('can_turn_on')
  })
  it('asks the owner to open a preview first', () => {
    expect(sendSwitchView({ ...owner, firstPreviewAt: null })).toBe('preview_first')
  })
  it('lets the owner turn sending off', () => {
    expect(sendSwitchView({ ...owner, sendEnabled: true })).toBe('can_turn_off')
  })
  it('has nothing to offer without AH, or for other members', () => {
    expect(sendSwitchView({ ...owner, ahEnabled: false })).toBe('none')
    expect(sendSwitchView({ ...owner, role: 'member' })).toBe('none')
    expect(sendSwitchView(null)).toBe('none')
  })
})
