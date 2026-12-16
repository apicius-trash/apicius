# 0028. Editing recipe steps: reword, add, remove and reorder, with step photos following their step

- Status: Proposed (Chris decided 16 Dec 2026; David to review)
- Date: 2026-12-16
- Deciders: Chris
- Related: ADR 0015 (recipe editing, extended here), ADR 0010 and 0027 (swaps hold rewritten steps), ADR 0025 (colors in steps), ADR 0009 and 0013 (where step photos come from), `src/lib/recipeEdit.js`, `save_recipe_edit()`

## Context

ADR 0015 lets people edit the name, ingredients and times, and left the steps alone. Gemini sometimes misreads a step, and people want to adapt one ("bake 5 minutes longer in my oven") or add a step the card skips. Three things make steps harder than the fields so far:

- **Step photos are tied to a step by its position.** `recipe_step_images` holds one row per photo with a `step_index`; moving a step would pair it with the wrong photo.
- **Copies have no files of their own** (ADR 0015 point 5). They show the original's step photos by index through `copied_from`, and a recipe row may only point at files in its own uploader's storage folders, because the storage DELETE policy trusts the paths on a person's own rows. A copy therefore cannot hold the original's file paths.
- **Saved swap options** (ADR 0010, 0027) contain steps rewritten from the original ones (`steps_all`, `steps_half`). Once the steps change they no longer match.

## Decision

1. **What can be edited** (Chris, 16 Dec): the steps of a recipe, in the same edit sheet as the rest: reword a step, **add** one, **remove** one and **reorder** them (move up and down; no dragging). Everything else about editing is as in ADR 0015: the uploader chooses replace or copy, anyone else gets a private copy, an admin Reparse replaces the edits.
2. **Limits** are those of parsing (`RECIPE_LIMITS`): at least 1 and at most 40 steps, each 1 to 1500 characters, checked in the browser (`src/lib/recipeEdit.js`) and again in `save_recipe_edit`.
3. **Step photos follow their step** (Chris, 16 Dec). In the sheet each step shows its photo, if it has one. A moved step keeps its photo, a new step has none, a removed step's photo goes with it. The sheet sends the steps as a list of `{ text, photo }`, where `photo` says which existing photo the step keeps (or null).
4. **For an original (replace):** the photos are rows in `recipe_step_images` with a stable id. `save_recipe_edit` renumbers `step_index` of the kept rows to the steps' new positions and deletes the rows of removed steps. The files of removed photos stay in storage for now (nothing can delete them once their row is gone); clearing such leftovers is a later chore. Recipes with some steps without a photo are fine: the page shows photos with gaps (as it already does for link recipes, ADR 0009).
5. **For a copy:** a copy still holds no paths. Instead `recipes.step_photo_ids` (a `jsonb` array of photo row ids or nulls, one per step) says which of the original's photos each step shows. The page looks those rows up by id through the original (`files_recipe_id`), so a copy keeps its photos even when the original's uploader later edits or reorders its own steps (ids do not change). A copy of a copy maps through the first copy's list to the original's ids. If the original is deleted, the copy loses its step photos, as it loses its cover (ADR 0015 point 6); if one step's photo is deleted, that step shows none.
6. **Existing copies** get their `step_photo_ids` filled in by the migration from the original's photos as they are today (by index), so they stay correct once originals can be reordered.
7. **Saved swap options are deleted when the steps change** (Chris, 16 Dec). `save_recipe_edit` removes the recipe's `recipe_swaps` rows in that case; picks that used one return to the original through the foreign key (ADR 0010) and the next person who opens a swap asks Gemini again. A name, ingredient or time edit alone leaves them as they are. A copy starts with no swaps, as before.
8. **Nothing else changes:** nutrition is not re-estimated for a step edit (no Gemini call), weights, ingredient colors and the tap-for-amount popup read the new steps like any others, and the "edited by" record is as before.
9. **Built in steps**, each its own PR: (a) this ADR; (b) pure helpers in `src/lib` with tests first (validating and building the steps list, moving, removing and adding steps while keeping each photo, mapping a copy's photos); (c) migration: `recipes.step_photo_ids`, the backfill for existing copies, `save_recipe_edit` taking the steps with their photos and deleting swaps; (d) the Steps part of the edit sheet and the page showing photos with gaps and through `step_photo_ids`; (e) docs (`docs/database.md`, README, ADR 0015 note).

## Consequences

- Fixing or adapting a step is possible without a Reparse, and a Reparse still resets it.
- Editing steps of a recipe that households had swapped sends those households back to the original for this week, with no warning beyond the edit sheet saying so.
- One more column on `recipes`; no new table, no policy change, no new storage rule. The storage DELETE policy still never sees a path on a copy.
- Leftover files of removed step photos stay in storage until a cleanup is built.
- A Reparse of an original creates new photo rows with new ids, so copies of it lose their step photos (today a copy loses them when the step count changes).

## Alternatives considered

- **Reword only, no add, remove or reorder:** simplest and keeps every photo aligned; rejected by Chris (16 Dec) in favor of full editing.
- **Dropping the photos whenever the steps change:** simple, but an edit would lose the photos; rejected.
- **Copies holding the original's file paths in their own `recipe_step_images` rows:** breaks the own-folder rule, and the storage DELETE policy would let a copy's owner delete the original's file; rejected.
- **A copy's photo list by position** (original's step index): breaks as soon as the original's steps are reordered; ids avoid that.
- **Keeping the old swap options:** their rewritten steps would no longer match the edited ones; rejected.
