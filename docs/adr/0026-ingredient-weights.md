# 0026. Show a weight for every ingredient, for people who weigh things

- Status: Proposed (Chris decided 15 Dec 2026; David to review)
- Date: 2026-12-15
- Deciders: Chris
- Related: ADR 0015 (recipe editing), ADR 0010 (protein swaps), ADR 0017 and 0016 (checking Gemini's reply), ADR 0019 (ingredient order, admin backfill), ADR 0020 (share links), `src/lib/units.js`, `src/lib/scaling.js`

## Context

Many cooks weigh ingredients. A recipe that says "1 cup flour" or "2 poblano peppers" gives them nothing to put on a scale. Today the app converts mass to mass and volume to volume only (`toBaseUnit` in `src/lib/units.js`), and an ingredient given by volume or by count never gets a weight. A cup of flour and a cup of honey weigh very differently, and an onion has no fixed size, so any weight for those is an estimate.

## Decision

1. **Gemini estimates the weight when it reads the recipe.** `parse-recipe` adds one field per ingredient, `weight_g`: the estimated grams of the amount written on that line (the whole line, at the recipe's own servings). It is null when the line is already a weight (the recipe's own number is used) and when no sensible weight exists ("to taste", "a pinch"). The rule given to Gemini is the usual weight of the item or the density of the ingredient, rounded, never invented for something it cannot judge.
2. **Stored with the ingredient.** A new nullable column `ingredients.weight_g numeric(8,1)` (null = unknown). No new table, so the existing row-level security on `ingredients` applies unchanged. The migration adds the column and includes rollback SQL.
3. **Checked like every other field Gemini returns** (ADR 0016): in `cleanParsedRecipe` a weight is kept only when it is a number above 0 and at most 50,000 g; anything else becomes null.
4. **An estimate always looks like one.** It is shown as "~120 g" in muted text beside the recipe's own amount, so it is never mistaken for a number from the recipe. A line already given by weight (g, kg, oz, lb) is shown in the viewer's mass unit as an exact conversion, with no "~".
5. **The viewer's unit decides how it is shown.** Metric viewers see grams (kilograms from 1,000 g); US viewers see ounces and pounds (pounds from 16 oz). Rounding is to a sensible step (whole grams under 20 g, 5 g up to 500 g, 10 g above) so "~118.4 g" never appears.
6. **It scales with the recipe.** A weight is multiplied by the same scale factor as the quantity on its line, in `scaleIngredients`. A protein swap that halves a line halves its weight; a line added by a swap has no weight in this first version. Chris wants swapped-in lines to get weights too (15 Dec): the swap suggestions already come from Gemini (`suggest-swaps`), so asking it for `weight_g` in the same reply is cheap, and it is planned as a follow-up step once the weights for normal recipes work (step (h) below).
7. **Shown in the ingredient list only**, on the recipe page and on the shared-recipe page (the shared-recipe function returns `weight_g` too). Not in the steps notes and not on the Shopping tab in this version.
8. **A switch above the ingredient list, off by default,** remembered on the device (`localStorage`), like the step-color switch. People who do not weigh things see no change.
9. **Older recipes** have no weights until they are reparsed or an admin runs a backfill, built like the ingredient-order backfill (ADR 0019): a function `backfill-ingredient-weights`, admins only, batches of ready recipes whose new `recipes.weights_estimated_at` is empty, sending Gemini each ingredient list (names, quantities, units; nothing about people) and applying only answers that pass the same check as point 3. Reparse fills weights as part of the normal parse.
10. **Editing** (ADR 0015): when the owner changes only the quantity of a line, its weight is scaled by the same ratio; when the name or unit changes, the weight is cleared, because the old estimate no longer fits. A cleared weight shows nothing and comes back on Reparse or the backfill.
11. **Built in steps**, each its own PR: (a) this ADR; (b) the pure functions in `src/lib` (formatting, rounding, unit choice, scaling, the output check) with tests written first; (c) migration, the parse prompt, the check in `recipeOutput.ts` and the shared-recipe output; (d) the switch and the display on both pages; (e) the backfill function and its admin button; (f) the editing rule; (g) docs (`docs/database.md`, README, `docs/privacy` if needed); (h) later: weights for lines added by a protein swap, from the same Gemini reply that suggests the swap.

## Consequences

- Cooks who weigh get a number for everything, clearly marked where it is a guess.
- Estimates will sometimes be off (a large onion, a packed cup). This is why they are marked, off by default, and never replace the recipe's own amount.
- A little more output per parse (one number per ingredient). No extra Gemini call for new recipes.
- Old recipes show nothing until reparsed or backfilled; the switch can be on and a line can still lack a weight.
- One nullable column and one date column; nothing is exposed that is not already visible with the recipe.
- A weight is only as current as the line it belongs to; the editing rule keeps it from going stale.

## Alternatives considered

- **A table of densities and typical item weights in code:** free and instant for old recipes, but it only covers what is in the table and cannot judge odd items. Can still be added later as a fallback when Gemini gives nothing.
- **Table first, Gemini for the rest:** best coverage, but two sources to explain and test.
- **Ask Gemini each time someone opens a recipe:** slow and costs tokens on every view.
- **A separate grams column in the list:** rejected; "~120 g" next to the amount keeps the list compact and makes the estimate obvious.
- **On for everyone:** rejected (Chris, 15 Dec); it adds clutter for people who do not weigh.
