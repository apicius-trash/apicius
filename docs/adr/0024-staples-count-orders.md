# 0024. Staples count orders, not calendar weeks

- Status: Proposed (Chris decided 14 Dec 2026; David to review)
- Date: 2026-12-14
- Deciders: Chris
- Related: ADR 0001 (households), ADR 0005 (rollout), the staples and stock-up planner (`src/lib/staples.js`, `src/lib/stockup.js`, `src/lib/planWeek.js`)

## Context

The planner decides which staples go into an order from the calendar. It takes the Monday of the week of the run date, and a staple with `cadence_weeks` N is due when N whole Monday-to-Sunday weeks have passed since the week it was last added (`last_added_on`). A bonus stock-up is stored as a date (`covered_until`) and compared with the same weeks. `household_weekly_runs.week_start` is also that Monday.

This goes wrong when someone orders on different days. On 13-14 Dec 2026 Chris built the order on a Sunday after ordering the week before on a Monday. Both fall in the same Monday-to-Sunday week, so the planner treated the staples as already added "this week" and left several out of the cart. He places one order a week and cannot know the delivery date until checkout on Albert Heijn (AH), so no date picker can fix this.

A second effect, which this ADR does not change: AH bonuses reset on Monday and apply by delivery date (AH Belgium's help says so; Chris sees the same). An order built from Friday to Sunday is priced with the current week's bonus but may be delivered in the next one.

## Decision

1. **An order is one cycle.** What passes between orders is counted in orders, not in days or calendar weeks. Every **real send** to AH (a `household_weekly_runs` row that ends `done` or `partial`) is one order. The preview, a failed run and a send that the person marks "not a new order" (point 5) are not.
2. **Cadence counts orders.** A staple that is due every N weeks (`cadence_weeks`, shown to the person as "every N orders") is due when N orders have gone by since it was last added. A weekly staple (N = 1) is in every order. A staple that has never been added is due ("first time"). The new column `orders_since_added` (smallint, null = never added) holds the count: set to 0 when the staple is added by an order, increased by 1 for every other active staple after each order.
3. **Stock-up counts orders.** A bonus stock-up covers a number of orders, not a date. The new column `covered_orders` (smallint, default 0) holds how many future orders the stock lasts; each order lowers it by 1 (not below 0). A staple with `covered_orders` of 1 or more is not due ("covered"); at 0 the normal rule applies, and "running out" is the last covered order. `max_weeks_stock` and `usage_per_week` mean orders in the same way (the screens say "orders" instead of "weeks"). The stock-up quantity is computed from the same usage figures as before.
4. **`skip_next` counts orders too:** it skips the next order and is cleared by it. This is how it already works.
5. **Guard against a double send.** A real send within **4 days** of the household's previous real send asks "Is this a new order?" with the answers "Yes, a new order" (counts as an order) and "No, just updating the same order" (sends the lines but changes no counters). Default is the second answer. The 4 days is a starting value for Chris to confirm, kept in one constant.
6. **The calendar stops deciding staples.** `planWeek` no longer needs the run date's week to decide which staples are due. `household_weekly_runs.week_start` stays as the record of when the order was built; `households.run_weekday` stays as the usual day for reminders and the scheduled run (ADR 0005 phase 7) and no longer affects what is in the order.
7. **Bonus is left as it is.** The preview and the stock-up use the bonus that AH returns when the order is built. Chris's separate idea of showing both this week's and next week's bonus, or a note, for orders built from Friday to Sunday is kept on the board and is not part of this change.
8. **Existing data.** The migration adds the two columns and fills them from today's dates, so no staple shifts: `orders_since_added` is the number of the household's real sends after `last_added_on` (from `household_weekly_runs`; where runs are no longer kept, the calendar weeks since it was added), and `covered_orders` is the whole weeks left in `covered_until`, rounded up. `last_added_on` and `covered_until` stay for now as a record and are removed in a later PR once nothing reads them (ADR 0005, add first and remove later). Rollback SQL is included.
9. **Who updates the counters.** Only the send function (`retailer-send`, service connection), in the same transaction that finishes the run. A browser, including the preview, never changes them. The preview shows what the next order would do and says so ("next order: staples X and Y due, Z covered").
10. **Built in steps**, each its own PR: (a) this ADR; (b) pure planner changes in `src/lib` with tests written first (`checkStaple`, `planStaples`, `planStockUp`, `nextDueWeek` becoming "next due order", the double-send check); (c) migration with the two columns and backfill; (d) `retailer-send` writes the new counters and the double-send answer is passed in; (e) the screens: wording ("every N orders"), the double-send question, the preview text; (f) docs (`docs/database.md`, README, architecture) and removing the old reads.

## Consequences

- An order built on any day contains every staple that is due; two orders in one calendar week no longer clash, and a Sunday order followed by a Monday order is two orders as they are meant to be.
- "Every 2 weeks" now means "every 2nd order". For someone who skips a week, it follows the orders they actually placed, which is what Chris wants.
- Stock-up cover is counted in orders, so a skipped week does not use up the stock and an extra order does.
- One more question when a second send follows within 4 days; the default answer is safe (nothing advances).
- A migration touches every household's staples. The backfill and its rollback need review before they run on production.
- The preview and the real send must agree on what "due" means; both use the same planner functions, and the tests cover the shared rules.

## Alternatives considered

- **A delivery-date or "order for" week picker:** rejected (Chris, 14 Dec); the delivery date is only known at AH checkout, and he places one order a week anyway.
- **Guess the week from the day of the build** (a Friday to Sunday build counts as next week): rejected; wrong guesses leave staples out silently, the problem this fixes.
- **Keep calendar weeks and add a "count this as next week" button:** rejected; it fixes one case and leaves the rule hard to explain.
- **Keep dates in the data and only change how the planner reads them:** rejected for stock-up and cadence; the orders actually placed are the real record, and an order count is easier to explain than a date.

## Status of the steps (14 Dec 2026)

- (a) this ADR: done.
- (b) planner counts orders (`staples.js`, `stockup.js`, `planWeek.js`, `weekPreview.js`, `orderGuard.js`) with tests: done.
- (c) migration `20261214000001_staples_count_orders.sql` (`orders_since_added`, `covered_orders`, backfill): done.
- (d) `retailer-send` and `sendPlan.ts` validate and save the counters: done.
- (e) screens: "every N orders" wording, "next order / in N orders" in the preview, and the "Is this a new order?" question for a second send within 4 days (`SendToAhPanel.jsx`): done.
- (f) docs: this section, `docs/database.md` and the record of processing: done.
- Later: a migration that drops `covered_until` (and `last_added_on` if nothing reads it) once the counters have run in production for a few weeks.
- Open: AH bonuses apply by delivery date (see Decision 7); showing both this week's and next week's bonus on Friday to Sunday builds is a separate idea on the board.
