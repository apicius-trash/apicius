// Which waiting friend request the pop-up shows next: the oldest one the person has not put
// off with "Not now" during this visit. → the request, or null when there is nothing to show.
export function nextRequestToShow(requests, dismissedIds = new Set()) {
  return [...(requests ?? [])]
    .filter(r => !dismissedIds.has(r.id))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0] ?? null
}
