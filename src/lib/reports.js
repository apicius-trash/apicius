// Reporting a recipe (docs/adr/0017 rule 6, step f part 1). Pure; the Report button is in
// RecipePreviewPanel and the admin side is the Review uploads page. Tested in src/tests/reports.test.js.

export const REPORT_REASONS = [
  { id: 'not_a_recipe', label: 'Not a recipe' },
  { id: 'explicit', label: 'Sexual or explicit content' },
  { id: 'illegal', label: 'Illegal content' },
  { id: 'personal_data', label: "Someone's personal data" },
  { id: 'copyright', label: 'Copyright' },
  { id: 'other', label: 'Other' },
]

export function reportReasonLabel(id) {
  return (REPORT_REASONS.find(r => r.id === id) ?? REPORT_REASONS[REPORT_REASONS.length - 1]).label
}

/** The reasons offered for a kind of item ('recipe', 'photo' or 'comment'): "not a recipe" only fits a recipe. */
export function reportReasonsFor(kind) {
  return kind === 'photo' || kind === 'comment' ? REPORT_REASONS.filter(r => r.id !== 'not_a_recipe') : REPORT_REASONS
}

/** Whether I may report this food photo: someone else's, and checked (others only see checked ones). */
export function canReportPhoto(photo, me) {
  return Boolean(photo && me && photo.owner_id !== me && (photo.check_status ?? 'ok') === 'ok')
}

/** Whether I may report this public comment: someone else's, and not already hidden. */
export function canReportComment(comment, me) {
  return Boolean(comment && me && comment.author !== me && !comment.hidden_at)
}

/** Whether I may report this recipe: someone else's ready recipe, not a copy. */
export function canReport(recipe, me) {
  return Boolean(recipe && me && recipe.status === 'ready' && !recipe.is_copy && recipe.uploaded_by !== me)
}

/** What to tell the person when sending a report failed; the code comes from the database function. */
export function reportErrorMessage(raw, kind = 'recipe') {
  const text = String(raw ?? '')
  if (text.includes('daily_limit')) return 'You have sent many reports today. Try again tomorrow.'
  if (text.includes('already_reported')) return `You already reported this ${kind}.`
  return 'Something went wrong. Try again.'
}

/** [{ reason, label, count }]: the reports of a recipe per reason, the most common first. */
export function reportReasonCounts(reports) {
  const counts = new Map()
  for (const r of reports ?? []) {
    const id = REPORT_REASONS.some(x => x.id === r?.reason) ? r.reason : 'other'
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const order = REPORT_REASONS.map(r => r.id)
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([reason, count]) => ({ reason, label: reportReasonLabel(reason), count }))
}
