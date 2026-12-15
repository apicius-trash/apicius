# 0027. Vegan swaps: meat, vegetarian and vegan, for everyone or half and half

- Status: Proposed (Chris decided 15 Dec 2026; David to review)
- Date: 2026-12-15
- Deciders: Chris
- Related: ADR 0010 (protein swaps, extended here), ADR 0016 and 0017 (checking Gemini's reply), ADR 0026 (ingredient weights, step h), ADR 0018 (courses, the same kind of backfill), `src/lib/proteinSwap.js`, `supabase/functions/_shared/swapOptions.ts`

## Context

Protein swaps (ADR 0010) turn a meat recipe vegetarian, add meat to a vegetarian one, or split the servings. A household that eats vegan, or one that cooks for a vegan guest, has no way to ask for that. Chris wants a third diet, vegan, and every combination: all meat, all vegetarian, all vegan, or any two diets half and half.

## Decision

1. **Three diets, in order of strictness: meat, vegetarian, vegan.** A choice is one diet for everyone, or two diets half and half: six choices plus Original. **Vegan means no animal products at all** (no meat, fish, dairy, eggs, honey or gelatine; also fish sauce, Worcestershire sauce, anchovies and stock made with animal fat).
2. **Every recipe offers every choice**, vegetarian and vegan recipes too. The choice that matches the recipe's own diet is shown as Original and needs no Gemini call.
3. **The recipe's own diet is stored.** A new nullable column `recipes.diet` (`meat`, `vegetarian` or `vegan`). `parse-recipe` asks Gemini for it with the rest of the recipe. When it is empty, the app uses what it uses today: protein "Vegetarian" means vegetarian, any other protein means meat, no protein means no swaps. Only recipes with protein "Vegetarian" can be vegan, so an admin backfill (built like the course backfill, ADR 0018) fills the diet for those recipes only.
4. **Swap options are saved per recipe and "family", as now** (`recipe_swaps.direction`, generated once, shared, with "Suggest other options"). The family says what the options turn the recipe into, so the `direction` check is widened from `to_vegetarian` and `to_meat` to also allow `to_vegan`, and three **pair families** for the combination of the two diets that are not the recipe's own: `mixed_vegetarian_vegan` (for a meat recipe), `mixed_meat_vegan` (for a vegetarian recipe) and `mixed_meat_vegetarian` (for a vegan recipe). Only the families that apply to a recipe are ever generated.
   - A "to" family (`to_vegan` on a meat recipe, say) gives **Everyone** that diet from `steps_all`, and **half and half with the original** from `steps_half`, exactly as in ADR 0010.
   - A pair family gives the **pair itself**, and holds its steps in `steps_half`. Each of its options carries a change set for each half (the less strict half and the stricter half), so the two halves can use different replacements. The household's pick uses mode `half`, like any half-and-half.
5. **Shared ingredients follow the strictest diet served.** Stock, sauces, frying fat and butter in a sauce cannot be split, so when any serving is stricter than the recipe, the whole dish uses the stricter version (a half-vegan dish uses vegetable stock and plant butter for everyone). Going the other way (to meat) a shared change applies only when everyone gets that diet, so the stricter half stays strict. `applySwap` enforces this in the app, as it does today for vegetarian; the prompt only asks Gemini to name the shared ingredients. Only the protein, cheese on top and similar are split between servings.
6. **Picks and shopping need no new columns.** `household_recipe_picks.swap_id` and `swap_mode` (`all` or `half`) already say which saved option and how it applies; the shopping list and the AH preview keep working through `swapIngredientsMap`.
7. **The recipe page shows it in two steps**: Everyone or Half & half first, then the diets (Everyone: Meat, Vegetarian, Vegan; Half & half: the three pairs). The recipe's own diet is marked Original.
8. **Weights for swapped-in lines** (ADR 0026, step h): the same Gemini reply that suggests the options also gives `weight_g` for each added ingredient, checked by the same rule (a number above 0 and at most 50,000 g, else null). Planned in the same step as the prompt change, so the prompt is changed once.
9. **Nutrition is still not recalculated** for a swap (ADR 0010 point 5).
10. **Built in steps**, each its own PR: (a) this ADR; (b) pure code with tests first: the diet type and which families a recipe needs (`swapChoicesFor`), the strictest-diet rule in `applySwap`, the prompt per family and the reply check, including `weight_g`; (c) migration (`recipes.diet`, wider `direction` check, rollback SQL) and the `parse-recipe` prompt; (d) `suggest-swaps` accepts the new families, and the diet backfill with its admin button; (e) the two-step choice on the recipe page and the new thinking icon; (f) docs (`docs/database.md`, README, a note in ADR 0010).

## Consequences

- A vegan household can cook any recipe, and a mixed table can be served from one pan plan.
- More Gemini calls: a recipe can now need three families instead of two, each generated once. The limit of 40 saved options per user per day (ADR 0010) is shared across families; raise it if people hit it.
- A pair on a meat recipe (half vegetarian, half vegan) is the hardest version for Gemini to write clearly; the check keeps only usable options and the prompt asks it to say which pan each step is for.
- Until `recipes.diet` is filled for older vegetarian recipes, a vegan recipe is treated as vegetarian; "All vegan" on it still works (Gemini finds nothing to change and offers little), and the backfill fixes the label.
- Existing saved swaps and picks keep working unchanged: the old two directions and both modes stay valid.

## Alternatives considered

- **Pairs built from two single swaps** (pick an option from each family and combine them): no extra family, but the steps cannot be rewritten for a combination Gemini never saw, and the amounts of the replaced protein would be split three ways. Rejected.
- **Detect the recipe's diet on the fly** from its ingredients each time: cheap to build, but slow, unstable between visits, and not testable. Rejected for a stored column.
- **A separate vegan filter instead of swaps**: finds recipes that are already vegan but cannot turn a recipe vegan. Could still be added later using `recipes.diet`.
- **Splitting shared ingredients too** (two stocks, two butters): longer shopping lists and harder steps for the cook. Rejected (Chris, 15 Dec).

## For David to check

- The pair families (point 4): the extra change set per half in `recipe_swaps.changes`.
- The migration: only a wider `CHECK` and one nullable column; no new table and no policy change.
