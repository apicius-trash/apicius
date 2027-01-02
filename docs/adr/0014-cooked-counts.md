# 0014. Cooked counts and ratings: notice when a recipe was cooked, then ask

- Status: Accepted (Chris and David, 4 Dec 2026)
- Date: 2026-12-04
- Deciders: Chris, David
- Related: ADR 0008 (shared catalogue), ADR 0011 (comments), "Keep screen on" (src/lib/wakeLock.js), This week's recipes (migration 20261201000001)

## Context

Chris wants recipes to show how often they were cooked, and how people liked them, without relying on people to remember to report it. The app can see how a recipe page is used: cooking keeps the page on screen for a long time with occasional taps, often with "Keep screen on" switched on; browsing takes seconds to minutes. A guess is not reliable enough on its own, but it is a good moment to ask.

## Decision

1. **Silent detection of a "possible cook"** in the browser, on the recipe page:
   - "Keep screen on" on and the page visible for at least 5 minutes, **or**
   - about 15 minutes of visible time within 3 hours, with a tap or scroll in at least 3 separate 5-minute windows.
   At most one possible cook per person per recipe per 12 hours (enforced on the server). Nothing is shown at that moment.
2. **Only the result is stored**, never a viewing history: person, household, recipe, when, how it was detected (`wake_lock` / `long_view`) and the few numbers behind it (minutes visible, minutes with the screen kept on, interaction windows, whether the recipe was in this week's recipes, phone or computer) for tuning (point 7).
3. **A check-in later.** The next time the person opens the app, at least an hour after the possible cook and not while still on that recipe, a small card asks: "It looks like you cooked *Recipe*. How was it?" with optional 1–5 stars and an optional comment, and **Yes** / **No** / *Not now*. Not answered after it was shown twice, or after 7 days, it stops asking. Several pending at once are shown as one card that steps through them.
4. **What counts.** Yes and unanswered possible cooks count as cooked; **No** removes it.
5. **Ratings.** From 1 to 5 stars, in tenths of a star since 2 Jan 2027 (whole stars before): tap a star, then − and + for the tenths. Each person's **latest** rating of a recipe counts once in its average.
6. **The comment** from the card is posted as a normal public comment in the recipe's **Everyone** thread (ADR 0011 note of 4 Dec), so the uploader gets a comment alert.
7. **Display, both views.** On recipes: "Cooked *N* times · by *P* people · ★ *avg* (*R* ratings)" for everyone, and "You've cooked this *n* times" for the household.
8. **Tuning.** Yes/No answers label the detections. An admin-only report shows the share of Yes per signal (for example phone vs computer, minutes visible). Thresholds live in one tested settings object in `src/lib`, so a change is a small reviewed PR. Later, optionally: record near misses (8–15 minutes) and occasionally ask about one, to find cooks the rules miss.
9. **Built in steps**, each its own PR: detection (pure `isCookSession()` with tests, `recipe_cooks` table, `record_possible_cook()`), the check-in card (`my_pending_cooks()`, `answer_cook()`), counts and ratings on recipes, the tuning report.

## Consequences

- New table `recipe_cooks` with RLS: a person reads and answers their own; counts and averages come from functions that return totals only (no list of who cooked what), except the household's own count.
- Privacy page: one paragraph — the app notes when a recipe looks cooked (from how long it stays open, not what you do elsewhere), asks you to confirm, and shows totals and average ratings; your rating and "cooked" count are shown only as part of those totals, your comment as a normal comment. Record of processing: a new row (contract / legitimate interest to be settled in review), kept until the person or recipe is deleted.
- Counts are estimates (unanswered ones count); the UI can say "about" until tuning shows the Yes rate is high.
- No new processor; nothing leaves Supabase.

## Alternatives considered

- **Only a "I cooked this" button:** simple and certain, but relies on people volunteering, which Chris wants to avoid.
- **Counting silently without asking:** no ratings, no way to correct false positives, no data to tune with.
- **Counting from AH sends or This week's recipes:** shows intent to cook, not cooking; kept as a signal only.
