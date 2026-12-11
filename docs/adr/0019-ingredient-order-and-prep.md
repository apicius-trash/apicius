# 0019. Ingredients in order of use, with prep notes

- Status: Accepted (Chris, 11 Dec 2026)
- Date: 2026-12-11
- Deciders: Chris
- Related: ADR 0015 (recipe editing), ADR 0018 (the same kind of admin backfill), migration 20261211000003

## Context

Ingredients are stored with a `display_order` and a `preparation` note, and the recipe page shows them as "onion, finely diced". The parse prompt never asked Gemini to order them by use or to fill the note, so the order followed the source (for kit cards, the kit's packing order) and prep was often missing.

## Decision

- **New recipes** (PDF, link, cookbook photos): `parse-recipe` adds an INGREDIENT ORDER AND PREPARATION section to the prompt (`INGREDIENT_RULES`). Ingredients are numbered in the order the steps first use them, those the steps never mention go last, and every prep the recipe applies (chopped, diced, grated, zested and so on) goes in `preparation`.
- **Existing recipes** get a light fix, not a reparse: the admin-only `backfill-ingredient-order` Edge Function takes 10 ready recipes at a time whose `ingredients_ordered_at` is empty, gives Gemini the numbered ingredients and the steps, and applies the answer: a new order only when it is an exact reshuffle of 1..n, and prep notes only where the ingredient has none. Names, amounts, covers, photos, courses, nutrition and moderation results are not touched, edited copies are fixed too. Run from Ingredient order on the Review uploads page.
- `recipes.ingredients_ordered_at` marks done recipes. parse-recipe sets it on every parse, so a Reparse also counts.
- The shopping list still ignores prep notes.

## Why not a full reparse

A reparse re-reads every source file, replaces the owner's edits (ADR 0015), re-runs every Gemini check (a recipe could end up held), redoes courses and nutrition, and cannot work for edited copies or recipes whose file is gone. The backfill only needs the ingredients and steps already stored.

## Consequences

- Gemini sees recipe text (ingredients, steps), nothing about people. Logs hold counts only.
- A recipe Gemini cannot answer stays unmarked; the backfill can be run again.
- Order of use is Gemini's judgement and can be wrong for unusual recipes; the owner can still edit the list (edits do not change `ingredients_ordered_at`).
