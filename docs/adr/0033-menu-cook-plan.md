# 0033. Cooking a whole menu: one prep list, a timeline and the steps

- Status: Accepted (Chris decided what it does, where and the three open questions, 17 Dec 2026; David agreed 25 Dec 2026)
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
2. **Part 1: the prep list.** Every ingredient in the menu that has a prep note, grouped by ingredient and prep: "Onion, finely diced: 3 in total (Soup 1, Pasta 2)", amounts scaled to the guest count and added up in the viewer's units like the shopping list. Groups are listed in the order of the ingredient's shopping aisle (produce first, so cutting boards are used in a sensible order). Ingredients with no prep note go in a second list under it, **Measure out** (Chris, 17 Dec), in the same order and with the same scaling. Different wordings of the same prep ("diced", "finely diced") stay separate lines: matching them is Gemini's job, not a rule I can test. Each line has a tick box.
3. **Part 2: the timeline, optional.** The serving time is optional (Chris, 17 Dec): without one the page shows the prep list and the steps, and no timeline. When the viewer enters when the food should be on the table, the timeline appears. The plan shows: when to start each recipe's cooking (serving time minus its `cook_time_minutes`, longest first), and a prep block before the first of those, as long as the recipes' prep times added up (one cook; an estimate, not a saving we can measure). It says plainly that these are the recipes' own times, and that ovens, hobs and pans are not checked. By default one serving time covers the whole menu; the viewer can also, optionally, give a course (starters, mains…) its own serving time, and its recipes then work back from that.
4. **Part 3: the cooking steps.** Each recipe's steps in menu order, scaled to the guests, each step with a tick box, a recipe at a time (a closed list that opens). **A menu remembers a swap per recipe** (Chris, 17 Dec): each recipe on a menu can be set to one of its saved swap options (vegetarian, vegan, half and half), and the prep list, measure-out list and steps use it. See point 10. Steps still say "dice the onion"; the plan does not try to cross out prep that part 1 already covers.
5. **Nothing is stored for this.** Ticks and the serving time live in the browser only (not in the database, not sent anywhere). The page only reads.
6. **Logic is pure and tested** in `src/lib/cookPlan.js`: grouping and adding up prep (reusing the shopping list's scaling and merging), the aisle order, the timeline from a serving time, and clock formatting. The page only draws.
7. **The link page needs every recipe at once.** `shared-menu` gets one more request, `{ token, cook: true }`, answering `{ state: 'ok', menu: { name, guests }, recipes: [{ n, course, recipe }], days_left }` with each recipe through the same `publicRecipeView` whitelist as `{ token, item }`, so a visitor sees nothing they could not already open one by one (at most 30 recipes, covers left out). Each recipe also carries `swap`, the option the menu chose (point 10). No new table, migration, secret or processor. In the app the page reads recipes and ingredients with the member's own access, as the menu editor does.
8. **Privacy:** no new data is stored; the public answer is the sum of answers visitors can already get. The privacy page and the record of processing get one sentence each; the terms version does not change.
9. **Built in steps**, each its own PR: (a) this ADR; (b) tested pure code (prep list, measure-out list, timeline, clock); (c) migration for the swap per menu recipe, `save_menu` and `shared-menu` changes, and the `cook` request; (d) a swap choice for each recipe in the menu editor; (e) the cook page in the app; (f) the cook page on the link; (g) docs (privacy page, record of processing, `docs/database.md`, README).
10. **A swap per menu recipe.** `menu_recipes` gets `swap_id` and `swap_mode` (`'all'` or `'half'`), both null for the recipe as written, with a foreign key on the recipe and swap together like `household_recipe_picks`, so a deleted swap returns the recipe to the original. `save_menu` items accept them and check that the swap belongs to that recipe. The menu editor shows the recipe's saved swap options in a dropdown, like the recipe screen. The cook page applies the swap with the same `applySwap` as the rest of the app. On the link page, `/m/<token>/<n>` and the cook request answer with `swap: { index, mode }` (or null): the place of the chosen option in the recipe's public list of options, and its mode. The page applies it with the same `applySwap` (the function never rewrites a recipe itself, so there is one implementation, and no database id of a swap leaves the server), and the visitor can still switch options on a recipe page as before (ADR 0029). The shopping list button on a menu uses the same swap in the pick (`swap_id`, `swap_mode`), so what you shop for is what you cook. No new table; one migration with RLS unchanged.

## Built

All seven steps are done (17 Dec 2026): `src/lib/cookPlan.js` (prep list, timeline), `src/lib/cookPage.js` (swaps applied, steps scaled, timeline rows, ticks, the link page's recipes), migration `20261217000002_menu_swaps.sql`, the `shared-menu` function, `src/lib/menuSwaps.js` and the swap dropdown in the menu editor, `src/components/CookPlan.jsx` (the one screen), `/menus/:id/cook` and `/m/:token/cook`. The ticks, guest count and serving times are kept in the browser's local storage so a reload on a phone does not lose them; they never leave the device.

## Consequences

- The prep list is only as good as the prep notes: recipes without them add nothing to part 1. Running Ingredient order on the Review page (ADR 0019) fills many of them, and the owner can edit the rest.
- Timelines are rough. Recipes with no `cook_time_minutes` are listed without a start time.
- A menu of 30 recipes makes the cook request large (all ingredients and steps); the limit of 30 keeps it bounded, and only the cook page asks for it.
- Menus change a little: a recipe on a menu can carry a swap, so ADR 0031's menu pages, shopping-list button and `shared-menu` answers all take it into account (point 10).
- Ticks are per browser: a second cook on another phone has their own list. A shared, saved checklist would need a table and is a later idea.

## Questions answered (Chris, 17 Dec)

- A serving time per course: optional, on top of one time for the menu (point 3). The serving time itself is also optional.
- "Measure out" lines for ingredients with no prep note: yes (point 2).
- A menu remembers a swap per recipe: yes (point 10).

## Alternatives considered

- **Asking Gemini for a full cooking schedule:** per-step times and oven use are not stored, so it would be invented. Not for v1; it needs structured step data first.
- **Merging prep wordings by code:** too fragile; a wrong merge tells the cook to cut the wrong amount.
- **Saving ticks in the database for the household:** useful, but a table, RLS and sync for a one-evening checklist; later if wanted.

## Note: servings per dish (25 Dec 2026)

One "Serves" number for the whole menu was too blunt: a big main and a small side are not cooked for the same number of
people. Each recipe on a menu can now have its own number of servings (`menu_recipes.servings`, 1 to 100, NULL = the
menu's guests; migration 20261225000001, set through `save_menu`).

- **Menu page:** each dish row has a Serves box that shows the menu's number until set. Emptying it returns the dish to the
  menu's number, and changing the menu's Serves moves every dish that has no number of its own.
- **Shopping list button, cook plan, link page:** each dish is scaled to its own number (`entryServings`, `menuPicks`,
  `prepPlan` with a number per recipe, `dishGuests`). On the link page a recipe starts at its dish number; a `?guests=` the
  visitor chose still applies to every dish that has no number of its own.
- **Cook plan:** a "Servings per dish" section lets you change a dish for this cooking. Those numbers stay on the device
  (like the ticks); they are not written back to the menu.
- **Cook this menu** saves the menu first when it has unsaved changes, so the plan shows what is on screen.
