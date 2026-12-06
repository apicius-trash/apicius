// Cooked counts (ADR 0014, step 1): decide in the browser whether a recipe page was used for
// cooking. Pure; src/hooks/useCookDetection.js measures the page and calls these.
//   wake_lock  "Keep screen on" on, and the page visible, for at least 5 minutes
//   long_view  at least 15 visible minutes, with a tap or scroll in 3 separate 5-minute windows
// The measuring restarts after 3 hours; the server keeps one possible cook per person per
// recipe per 12 hours. Change the numbers here only (they are tuned from Yes/No answers).

export const COOK_RULES = {
  wakeLockMinutes: 5, visibleMinutes: 15, windowMinutes: 5, minWindows: 3, spanHours: 3, cooldownHours: 12,
}

const MIN = 60_000

/** How many separate windows (5 minutes from the start) had at least one tap or scroll. */
export function interactionWindows(times, start, rules = COOK_RULES) {
  const size = rules.windowMinutes * MIN
  return new Set((times ?? []).map(t => Math.floor((t - start) / size))).size
}

/** 'wake_lock' | 'long_view' | null for a session { visibleMs, wakeLockMs, windows }. */
export function cookMethod(session, rules = COOK_RULES) {
  if (!session) return null
  const { visibleMs = 0, wakeLockMs = 0, windows = 0 } = session
  if (wakeLockMs >= rules.wakeLockMinutes * MIN && visibleMs >= rules.wakeLockMinutes * MIN) return 'wake_lock'
  if (visibleMs >= rules.visibleMinutes * MIN && windows >= rules.minWindows) return 'long_view'
  return null
}

const minutes = (ms) => Math.round(((ms ?? 0) / MIN) * 10) / 10

/** The few numbers stored with a possible cook, for tuning (ADR 0014 point 2). */
export function cookFeatures(session, { inThisWeek = false, phone = false } = {}) {
  return {
    visible_minutes: minutes(session?.visibleMs),
    wake_lock_minutes: minutes(session?.wakeLockMs),
    interaction_windows: session?.windows ?? 0,
    in_this_week: Boolean(inThisWeek),
    device: phone ? 'phone' : 'computer',
  }
}

// Check-in (ADR 0014 point 3): which possible cooks to ask about now, and the card's title.
const HOUR = 3_600_000

/** Possible cooks to ask about: ≥ 1 hour old, ≤ 7 days old, shown < 2 times, not the open recipe; oldest first. */
export function cooksToAsk(cooks, { now = Date.now(), currentRecipeId = null } = {}) {
  return (cooks ?? [])
    .filter(c => {
      const age = now - Date.parse(c.detected_at)
      return age >= HOUR && age <= 7 * 24 * HOUR && (c.shown_count ?? 0) < 2 && c.recipe_id !== currentRecipeId
    })
    .sort((a, b) => Date.parse(a.detected_at) - Date.parse(b.detected_at))
}

/** "It looks like you cooked X. How was it?" — or, for several, "You may have cooked N recipes. How were they?" */
export function checkInTitle(cooks) {
  const list = cooks ?? []
  if (list.length > 1) return `You may have cooked ${list.length} recipes. How were they?`
  return `It looks like you cooked ${list[0]?.recipe_name || 'a recipe'}. How was it?`
}

// Counts on recipes (ADR 0014 point 7).
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** "Cooked 14 times · by 6 people · ★ 4.3 (9 ratings)" from recipe_cook_stats(); null when never cooked. */
export function cookedLabel(stats) {
  const cooks = Number(stats?.cooks) || 0
  if (cooks < 1) return null
  const people = Number(stats?.people) || 0
  const ratings = Number(stats?.rating_count) || 0
  const avg = Number(stats?.rating_avg)
  const parts = [`Cooked ${plural(cooks, 'time', 'times')}`]
  if (people > 0) parts.push(`by ${plural(people, 'person', 'people')}`)
  if (ratings > 0 && Number.isFinite(avg)) parts.push(`★ ${avg.toFixed(1)} (${plural(ratings, 'rating', 'ratings')})`)
  return parts.join(' · ')
}

/** "You've cooked this once" / "You've cooked this 3 times" for the household; null for none. */
export function householdCookedLabel(n) {
  const count = Number(n) || 0
  if (count < 1) return null
  return count === 1 ? "You've cooked this once" : `You've cooked this ${count} times`
}

// Tuning report (ADR 0014 point 8, admin only): share of Yes per signal, from cook_tuning_report().
export const TUNING_MIN_ANSWERS = 10
const TUNING_SIGNALS = [
  { signal: 'method', title: 'How it was noticed', labels: { wake_lock: 'Screen kept on', long_view: 'Long view' } },
  { signal: 'device', title: 'Device', labels: { phone: 'Phone', computer: 'Computer' } },
  { signal: 'in_this_week', title: "In this week's recipes", labels: { true: 'Yes', false: 'No' } },
  { signal: 'visible', title: 'Minutes on screen' },
  { signal: 'wake_lock', title: 'Minutes with the screen kept on' },
  { signal: 'windows', title: '5-minute windows with a tap or scroll' },
]

/** Rows { signal, bucket, sort, cooks, yes, no, unanswered } → tables in a fixed order, with yesShare and tooFew. */
export function tuningTables(rows) {
  const list = rows ?? []
  return TUNING_SIGNALS.map(({ signal, title, labels }) => ({
    signal,
    title,
    rows: list
      .filter(r => r.signal === signal)
      .sort((a, b) => Number(a.sort) - Number(b.sort))
      .map(r => {
        const yes = Number(r.yes) || 0, no = Number(r.no) || 0
        const answered = yes + no
        return {
          bucket: r.bucket,
          label: labels?.[r.bucket] ?? r.bucket,
          cooks: Number(r.cooks) || 0,
          yes, no,
          unanswered: Number(r.unanswered) || 0,
          answered,
          yesShare: answered ? yes / answered : null,
          tooFew: answered < TUNING_MIN_ANSWERS,
        }
      }),
  })).filter(t => t.rows.length)
}

/** 0.75 → "75%"; null → "–". */
export function yesShareLabel(share) {
  return share == null ? '–' : `${Math.round(share * 100)}%`
}

/** "Cooked 14× · ★ 4.3" for a recipe card; null when never cooked. */
export function cookedCardLabel(stats) {
  const cooks = Number(stats?.cooks) || 0
  if (cooks < 1) return null
  const ratings = Number(stats?.rating_count) || 0
  const avg = Number(stats?.rating_avg)
  return ratings > 0 && Number.isFinite(avg) ? `Cooked ${cooks}× · ★ ${avg.toFixed(1)}` : `Cooked ${cooks}×`
}

/** Unique, non-empty ids in batches of `size` (recipe_cook_stats takes up to 200 at a time). */
export function chunkIds(ids, size = 200) {
  const unique = [...new Set((ids ?? []).filter(Boolean))]
  const out = []
  for (let i = 0; i < unique.length; i += size) out.push(unique.slice(i, i + size))
  return out
}
