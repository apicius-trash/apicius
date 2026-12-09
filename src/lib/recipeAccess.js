// Who may open a recipe's original PDF (ADR 0017, decided 9 Dec 2026): the uploader and admins.
// Everyone else sees the extracted recipe with its cover and step photos. The database enforces
// the same rule on the file itself (migration 20261209000002); this only decides whether to offer it.
//
// The PDF's own path says whose it is (recipes/<uploader id>/<name>.pdf), which also holds for an
// edited copy that shows its original's file.

export function canOpenOriginalPdf(recipe, me, isAdmin) {
  const path = recipe?.storage_path
  if (!path || !me) return false
  return Boolean(isAdmin) || path.startsWith(`recipes/${me}/`)
}
