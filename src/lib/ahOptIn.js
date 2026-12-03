// Albert Heijn self opt-in (3 Dec 2026, ADR 0005 note): which switch the household's AH card
// and weekly preview offer. Only the household owner may switch AH on (after confirming they
// understand what linking does) or off; sending can be turned on once a preview has been opened.
// The database functions set_ah_enabled() / set_send_enabled() enforce the same rules. Pure.

/** For the AH card: 'switch_on' | 'switch_off' | 'ask_owner' | 'nothing', and whether to confirm. */
export function ahSwitchView(household) {
  const role = household?.role
  if (role === 'owner') {
    return household.ahEnabled ? { show: 'switch_off', needsConfirm: false } : { show: 'switch_on', needsConfirm: true }
  }
  if (role && !household.ahEnabled) return { show: 'ask_owner', needsConfirm: false }
  return { show: 'nothing', needsConfirm: false }
}

/** For the weekly preview: 'can_turn_on' | 'preview_first' | 'can_turn_off' | 'none'. */
export function sendSwitchView(household) {
  if (household?.role !== 'owner' || !household.ahEnabled) return 'none'
  if (household.sendEnabled) return 'can_turn_off'
  return household.firstPreviewAt ? 'can_turn_on' : 'preview_first'
}
