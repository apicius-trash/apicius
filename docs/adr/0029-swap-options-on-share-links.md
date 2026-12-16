# 0029. Protein and vegan swap options on a shared link

- Status: Proposed (Chris decided 16 Dec 2026; David to review)
- Date: 2026-12-16
- Deciders: Chris
- Related: ADR 0020 (share links, extended here), ADR 0010 and 0027 (protein and vegan swaps), ADR 0016 (cleaning Gemini output), ADR 0028 (editing steps deletes saved options), `supabase/functions/_shared/sharedRecipe.ts`, `src/lib/proteinSwap.js`

## Context

Inside the app a recipe can be swapped: all vegetarian, all vegan, all with meat, or half and half in any pair of diets, from options Gemini suggested and the app saved (`recipe_swaps`, ADR 0010 and 0027). The public page of a share link (ADR 0020) shows only the original recipe, so a friend who opens a link never sees that a recipe can be made vegetarian or vegan. Friends inside the app already see a recipe's saved options on the normal recipe page; only the link page is missing them.

Two things limit what the public page can do. It has no login, so it must not call Gemini (that costs money and anonymous visitors could run it up), and what it shows is one whitelist (ADR 0020 point 8), so a new field is never published by accident.

## Decision

1. **The link page shows the swap options** (Chris, 16 Dec). Only the link page changes; sharing inside the app already works.
2. **A visitor switches like in the app.** Above the ingredients, a "Swap protein" section with the same two steps as the recipe page: Everyone or Half & half, then the diets (the recipe's own diet is the Original), then one of the saved options. Choosing one rewrites the ingredients and steps in the browser with the same `applySwap`, and scaling and units work on the result. Nothing is saved and nothing is sent anywhere; reloading shows the original again.
3. **Only options that already exist.** The page never asks Gemini. A diet choice with no saved option is not offered; a recipe with no options at all shows no swap section.
4. **What the public view gains** (still a whitelist): the recipe's diet, and its saved options as `{ direction, title, summary, changes, steps_all, steps_half }` in the order they were suggested, at most 12 per family. A change keeps only `kind`, `replaces` and the added ingredient's name, canonical name, amount, unit, note and weight. No option ids, batch numbers, creators or household picks. A malformed row is dropped, not repaired. The text is Gemini's, already checked when saved (ADR 0016); the public whitelist trims it again.
5. **The sharer can create the missing options** from the link section of the Share panel. It says which kinds of swap are ready (the recipe needs three families, ADR 0027) and offers "Add the missing swap options", which asks `suggest-swaps` for each missing family in turn. This is the same call, the same checks and the same daily limit as on the recipe page, so nothing new can be abused; it stops with a readable message at the first error. The button is shown to anyone who can create the link.
6. **No migration and no new function.** `shared-recipe` already runs without login with the service role and is already in both deploy lists; it reads `recipe_swaps` for the linked recipe and passes the rows through the whitelist.
7. **Editing steps empties the list** (ADR 0028 point 7): after a step edit the link page shows no options until someone creates them again.
8. **Privacy:** the options are recipe text written by Gemini; they hold no personal data and no other person. The privacy page and the record of processing get one sentence each (the link page can show swapped versions of the recipe); the terms version does not change, because nothing new about people is shown.
9. **Built in steps**, each its own PR: (a) this ADR; (b) tested pure code (public whitelist of options, which families are missing, which choices a page offers); (c) `shared-recipe` returns the options; (d) the picker on the public page; (e) the Share panel button; (f) privacy page, record of processing, ADR 0020 note, database docs and README.

## Consequences

- A recipe with no saved options looks as before on its link, until someone (the sharer, or anyone who swapped it in the app) creates them.
- Anyone with the link sees the saved options of that recipe, including options another member asked for. They are recipe text, with no name attached.
- Options are suggestions by Gemini and can be wrong; the page says so in one line, like the recipe page.
- The page ships `applySwap` and the menu code to visitors (a few kilobytes more).

## Alternatives considered

- **List the options as text only** (no switching): rejected (Chris, 16 Dec); the point is to see the recipe change.
- **Let visitors ask Gemini** for options: rejected; an anonymous page must not spend money.
- **Only options the sharer chose:** rejected; the saved options belong to the recipe, and a second "which options go on the link" setting is more to manage than it is worth.
- **Generate the options when the link is created, without asking:** rejected; it can take minutes and counts against the sharer's daily limit, so the sharer decides.
