// Reporting a recipe (docs/adr/0017 rule 6, step f part 1): who may report, why, and what admins see.
import { describe, it, expect } from 'vitest'
import { REPORT_REASONS, reportReasonLabel, canReport, reportErrorMessage, reportReasonCounts } from '@/lib/reports'

const me = 'u-me'
const recipe = (extra = {}) => ({ id: 'r1', status: 'ready', uploaded_by: 'u-ann', is_copy: false, ...extra })

describe('REPORT_REASONS', () => {
  it('lists the reasons of ADR 0017, each with an id and a label', () => {
    expect(REPORT_REASONS.map(r => r.id)).toEqual(['not_a_recipe', 'explicit', 'illegal', 'personal_data', 'copyright', 'other'])
    for (const r of REPORT_REASONS) expect(r.label.length).toBeGreaterThan(2)
  })
})

describe('reportReasonLabel', () => {
  it('gives the label of a reason, and Other for anything unknown', () => {
    expect(reportReasonLabel('explicit')).toBe('Sexual or explicit content')
    expect(reportReasonLabel('nonsense')).toBe('Other')
    expect(reportReasonLabel(null)).toBe('Other')
  })
})

describe('canReport', () => {
  it("allows reporting someone else's ready recipe", () => {
    expect(canReport(recipe(), me)).toBe(true)
  })

  it('does not allow reporting my own recipe', () => {
    expect(canReport(recipe({ uploaded_by: me }), me)).toBe(false)
  })

  it('does not allow reporting a recipe that is not ready, or a copy', () => {
    expect(canReport(recipe({ status: 'held' }), me)).toBe(false)
    expect(canReport(recipe({ status: 'pending' }), me)).toBe(false)
    expect(canReport(recipe({ is_copy: true }), me)).toBe(false)
  })

  it('does not allow anything when the recipe or me is unknown', () => {
    expect(canReport(null, me)).toBe(false)
    expect(canReport(recipe(), null)).toBe(false)
  })
})

describe('reportErrorMessage', () => {
  it('explains the daily limit and a repeat report', () => {
    expect(reportErrorMessage('daily_limit')).toBe('You have sent many reports today. Try again tomorrow.')
    expect(reportErrorMessage('already_reported')).toBe('You already reported this recipe.')
  })

  it('says to try again for anything else', () => {
    expect(reportErrorMessage('boom')).toBe('Something went wrong. Try again.')
    expect(reportErrorMessage(undefined)).toBe('Something went wrong. Try again.')
  })

  it('finds the code inside a database error message', () => {
    expect(reportErrorMessage('P0001: daily_limit')).toBe('You have sent many reports today. Try again tomorrow.')
  })
})

describe('reportReasonCounts', () => {
  it('counts the reports per reason, the most common first, in list order on a tie', () => {
    const reports = [{ reason: 'other' }, { reason: 'explicit' }, { reason: 'other' }, { reason: 'illegal' }]
    expect(reportReasonCounts(reports)).toEqual([
      { reason: 'other', label: 'Other', count: 2 },
      { reason: 'explicit', label: 'Sexual or explicit content', count: 1 },
      { reason: 'illegal', label: 'Illegal content', count: 1 },
    ])
  })

  it('treats an unknown reason as Other and copes with none', () => {
    expect(reportReasonCounts([{ reason: 'zzz' }])).toEqual([{ reason: 'other', label: 'Other', count: 1 }])
    expect(reportReasonCounts(null)).toEqual([])
  })
})
