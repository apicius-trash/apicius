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

/** Whether I may report this recipe: someone else's ready recipe, not a copy. */
export function canReport(recipe, me) {
  return Boolean(recipe && me && recipe.status === 'ready' && !recipe.is_copy && recipe.uploaded_by !== me)
}

/** What to tell the person when sending a report failed; the code comes from the database function. */
export function reportErrorMessage(raw) {
  const text = String(raw ?? '')
  if (text.includes('daily_limit')) return 'You have sent many reports today. Try again tomorrow.'
  if (text.includes('already_reported')) return 'You already reported this recipe.'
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
