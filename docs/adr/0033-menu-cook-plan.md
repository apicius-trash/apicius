# 0033. Cooking a whole menu: one prep list, a timeline and the steps

- Status: Proposed (Chris decided what it does and where, 17 Dec 2026; the details are my proposal; David to review)
- Date: 2026-12-17
- Deciders: Chris
- Related: ADR 0031 (menus), ADR 0019 (ingredient order and prep notes), ADR 0025 (ingredient colors in steps), `src/lib/ingredientMerge.js`, `src/lib/scaling.js`, `supabase/functions/shared-menu/index.ts`

## Context

A menu (ADR 0031) lists several recipes, but cooking them is still one recipe at a time. Chris wants one place to cook the whole menu "so all the prep can be done for all the items at once" (17 Dec). He chose, for the plan: a **combined prep list**, a **timeline to a serving time**, and then the **cooking steps per recipe**. It should work in the app and on the menu link page.

What the data allows today:

- Every ingredient has an amount, a unit and a `preparation` note ("finely diced", "peeled and sliced") written by Gemini (ADR 0019). Recipes made before that note existed may have none.
- A recipe has only two times, `prep_time_minutes` and `cook_time_minutes`. Steps are plain text with no times, temperatures or equipment attached to them.
- The shopping list already scales and adds up ingredients across recipes (`mergeIngredients`), and steps scale with `scaleStepText`.
- A menu has a guest count; picks and link visitors can change it.

## Decision

1. **A "Cook this menu" page** in the app (`/menus/:id/cook`, a button on the menu) and on the link page (`/m/:token/cook`, a button under the recipe cards). One shared component; the same screen for members and visitors. It starts at the menu's guest count and "Serves N" can be changed (not saved).
2. **Part 1: the prep list.** Every ingredient in the menu that has a prep note, grouped by ingredient and prep: "Onion, finely diced: 3 in total (Soup 1, Pasta 2)", amounts scaled to the guest count and added up in the viewer's units like the shopping list. Groups are listed in the order of the ingredient's shopping aisle (produce first, so cutting boards are used in a sensible order). Ingredients with no prep note are not listed here in v1. Different wordings of the same prep ("diced", "finely diced") stay separate lines: matching them is Gemini's job, not a rule I can test. Each line has a tick box.
3. **Part 2: the timeline.** The viewer enters when the food should be on the table. The plan shows: when to start each recipe's cooking (serving time minus its `cook_time_minutes`, longest first), and a prep block before the first of those, as long as the recipes' prep times added up (one cook; an estimate, not a saving we can measure). It says plainly that these are the recipes' own times, and that ovens, hobs and pans are not checked. One serving time for the whole menu in v1; serving courses one after another can come later.
4. **Part 3: the cooking steps.** Each recipe's steps in menu order, scaled to the guests, each step with a tick box, a recipe at a time (a closed list that opens). The recipes are shown as written: protein swaps are not part of a menu, so someone who wants a swap opens that recipe on its own page. Steps still say "dice the onion"; the plan does not try to cross out prep that part 1 already covers.
5. **Nothing is stored for this.** Ticks and the serving time live in the browser only (not in the database, not sent anywhere). The page only reads.
6. **Logic is pure and tested** in `src/lib/cookPlan.js`: grouping and adding up prep (reusing the shopping list's scaling and merging), the aisle order, the timeline from a serving time, and clock formatting. The page only draws.
7. **The link page needs every recipe at once.** `shared-menu` gets one more request, `{ token, cook: true }`, answering `{ state: 'ok', menu: { name, guests }, recipes: [{ n, course, recipe }], days_left }` with each recipe through the same `publicRecipeView` whitelist as `{ token, item }`, so a visitor sees nothing they could not already open one by one (at most 30 recipes, covers left out). No new table, migration, secret or processor. In the app the page reads recipes and ingredients with the member's own access, as the menu editor does.
8. **Privacy:** no new data is stored; the public answer is the sum of answers visitors can already get. The privacy page and the record of processing get one sentence each; the terms version does not change.
9. **Built in steps**, each its own PR: (a) this ADR; (b) tested pure code; (c) `shared-menu` `cook` request and its tested whitelist helper, the deploy needs nothing new; (d) the page in the app; (e) the page on the link; (f) docs (privacy page, record of processing, `docs/database.md`, README).

## Consequences

- The prep list is only as good as the prep notes: recipes without them add nothing to part 1. Running Ingredient order on the Review page (ADR 0019) fills many of them, and the owner can edit the rest.
- Timelines are rough. Recipes with no `cook_time_minutes` are listed without a start time.
- A menu of 30 recipes makes the cook request large (all ingredients and steps); the limit of 30 keeps it bounded, and only the cook page asks for it.
- Ticks are per browser: a second cook on another phone has their own list. A shared, saved checklist would need a table and is a later idea.

## Open questions (Chris and David)

- One serving time for everything, or a time per course (starters earlier than mains)?
- Should the prep list also offer "measure out" lines for ingredients with no prep note?
- Should a menu be able to remember a swap per recipe (it would change the prep list and the steps)?

## Alternatives considered

- **Asking Gemini for a full cooking schedule:** per-step times and oven use are not stored, so it would be invented. Not for v1; it needs structured step data first.
- **Merging prep wordings by code:** too fragile; a wrong merge tells the cook to cut the wrong amount.
- **Saving ticks in the database for the household:** useful, but a table, RLS and sync for a one-evening checklist; later if wanted.
