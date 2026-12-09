// Reporting a recipe (docs/adr/0017 rule 6, step f part 1): who may report, why, and what admins see.
import { describe, it, expect } from 'vitest'
import {
  REPORT_REASONS, reportReasonLabel, canReport, reportErrorMessage, reportReasonCounts,
  reportReasonsFor, canReportPhoto, canReportComment,
} from '@/lib/reports'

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

// Reporting food photos and public comments (step f part 2).
describe('reportReasonsFor', () => {
  it('offers every reason for a recipe', () => {
    expect(reportReasonsFor('recipe').map(r => r.id)).toEqual(REPORT_REASONS.map(r => r.id))
  })

  it('leaves out "not a recipe" for a photo or a comment', () => {
    for (const kind of ['photo', 'comment']) {
      const ids = reportReasonsFor(kind).map(r => r.id)
      expect(ids).not.toContain('not_a_recipe')
      expect(ids).toEqual(['explicit', 'illegal', 'personal_data', 'copyright', 'other'])
    }
  })

  it('offers every reason for a kind it does not know', () => {
    expect(reportReasonsFor('zzz').length).toBe(REPORT_REASONS.length)
  })
})

describe('canReportPhoto', () => {
  const photo = (extra = {}) => ({ id: 'p1', owner_id: 'u-ann', check_status: 'ok', ...extra })

  it("allows reporting someone else's photo, checked or with no state shown", () => {
    expect(canReportPhoto(photo(), me)).toBe(true)
    expect(canReportPhoto(photo({ check_status: undefined }), me)).toBe(true)
  })

  it('does not allow reporting my own photo, or one that is not checked', () => {
    expect(canReportPhoto(photo({ owner_id: me }), me)).toBe(false)
    expect(canReportPhoto(photo({ check_status: 'held' }), me)).toBe(false)
    expect(canReportPhoto(photo({ check_status: 'pending' }), me)).toBe(false)
  })

  it('does not allow anything when the photo or me is unknown', () => {
    expect(canReportPhoto(null, me)).toBe(false)
    expect(canReportPhoto(photo(), null)).toBe(false)
  })
})

describe('canReportComment', () => {
  const comment = (extra = {}) => ({ id: 'c1', author: 'u-ann', hidden_at: null, ...extra })

  it("allows reporting someone else's visible comment", () => {
    expect(canReportComment(comment(), me)).toBe(true)
  })

  it('does not allow reporting my own comment, or one already hidden', () => {
    expect(canReportComment(comment({ author: me }), me)).toBe(false)
    expect(canReportComment(comment({ hidden_at: '2026-12-09T10:00:00Z' }), me)).toBe(false)
  })

  it('does not allow anything when the comment or me is unknown', () => {
    expect(canReportComment(null, me)).toBe(false)
    expect(canReportComment(comment(), null)).toBe(false)
  })
})

describe('reportErrorMessage for photos and comments', () => {
  it('names what was reported in the repeat-report message', () => {
    expect(reportErrorMessage('already_reported', 'photo')).toBe('You already reported this photo.')
    expect(reportErrorMessage('already_reported', 'comment')).toBe('You already reported this comment.')
    expect(reportErrorMessage('already_reported')).toBe('You already reported this recipe.')
  })
})
