# 0015. Recipe editing: the uploader edits or copies, everyone else edits a private copy

- Status: Accepted (Chris and David, 6 Dec 2026)
- Date: 2026-12-06
- Deciders: Chris, David
- Related: ADR 0008 (shared catalogue, sharing with friends), ADR 0009 (links), ADR 0013 (cookbook photos), ADR 0014 (cooked counts), migration 20261206000001 (recipe insert columns and own-folder paths)

## Context

Recipes come from Gemini reading a PDF, a web page or cookbook photos. Gemini sometimes gets a name, an amount or a time wrong, and people also want to adapt a recipe to how they cook it. Today nobody can change a recipe: parsed fields are written only by Edge Functions, and every signed-in user sees every recipe (ADR 0008).

Two things limit the design:
- Since 20261206000001 a recipe row may only point at files in its uploader's own storage folders (`recipes/`, `covers/`, `pages/<uid>/…`), because the storage DELETE policy trusts the paths on your own rows. A copy made by someone else therefore cannot simply carry the original's `storage_path`, `cover_path` or `page_photos`.
- Nutrition is estimated from the ingredient list (or copied from the card), so it stops matching once ingredients change.

## Decision

1. **What can be edited** (Chris, 5 Dec): the **name**, the **ingredients and their amounts** (name, quantity, unit, preparation; add, remove, reorder), and the **times** (prep and cook minutes). Nothing else (steps, servings, cuisine, protein, cover) in this version.
2. **Someone who did not upload the recipe** gets **their own copy** when they save an edit. The original is unchanged.
3. **The uploader** chooses on save: **replace** the original, or **save as a copy**.
4. **A copy is private** (Chris, 6 Dec): it shows only to the person who made it and their household. It does not appear in other people's galleries, search or the food map's recipe links. They can still share it with friends (ADR 0008 shares), which lets those friends open it.
5. **A copy keeps a link to its original** (`copied_from`) and has **no files of its own**: while the original exists, the copy shows the original's PDF / page / photos and cover through that link (read access only). It is labelled "Your edited copy of *X* (added by *Y*)".
6. **Original deleted** (Chris, 6 Dec): copies stay, with their own name, ingredients, times and steps; they lose the PDF view and cover. `copied_from` becomes null.
7. **Nutrition is re-estimated by Gemini** when ingredients change (Chris, 6 Dec), from the new ingredient list, and shown with the usual "~" for estimates. One Gemini call per save that changes ingredients; name- or time-only edits don't call Gemini.
8. **Reparse replaces edits** (Chris, 5 Dec). An admin Reparse of an edited original re-reads the source and overwrites the edits; the app warns first ("This recipe was edited by its uploader on … — Reparse replaces those edits"). A copy has no source of its own; it is not reparsed.
9. **Saving goes through one database function** (`save_recipe_edit`), never direct table writes: it checks who may edit, validates the fields, writes the original or creates the copy (row + ingredients + steps), and records `edited_at` / `edited_by`. Ingredient canonical names (used for merging the shopping list) are worked out the same way as for parsed recipes.
10. **Built in steps**, each its own PR: (a) this ADR; (b) the edit screen and replace for the uploader, with pure validation in `src/lib/` (tests first); (c) private copies — `copied_from`, the recipe read policy, copy-or-replace for the uploader, files through the original; (d) nutrition re-estimate; (e) Reparse warning.

## Consequences

- **The recipe read policy changes** from "every signed-in user reads every recipe" to "every recipe that is not a copy, plus copies you or your household made, plus copies shared with you". Every query that lists recipes must keep working with that; galleries and search need no change because RLS filters them. Related tables that are readable by all (ingredients, step images, comments, cook counts) must not reveal private copies: their policies follow the recipe's.
- **Things attached to recipe ids** treat a copy as a different recipe: this week's list, shares, comments, cooked counts and protein swaps start empty on a copy. A household that had the original in its list keeps the original there.
- **Duplicate detection** (ingredient fingerprint) must ignore copies, so editing doesn't block or flag future uploads.
- **Storage**: copies never hold paths, so the own-folder rule and the storage DELETE policy stay as they are. Deleting a copy deletes no files.
- **Gemini**: one extra call per ingredient edit (nutrition only, no source document sent). No new processor.
- **Privacy page and record of processing**: one line — edits and copies are stored with who made them; copies are private to you and your household unless shared.
- **README** and the data model table document `copied_from`, `edited_at`, `edited_by` and the new function.

## Alternatives considered

- **Copies visible to everyone, marked "edited copy"**: rejected (Chris, 6 Dec) — near-duplicates would clutter every gallery.
- **Edit history / suggestions to the uploader** (like a wiki or pull request): more than needed now; could come later on top of `copied_from`.
- **Copying the original's files into the editor's folder**: duplicates storage and the uploader's PDF without their say; the link through `copied_from` avoids both.
- **Keep old nutrition marked "may be out of date"**, or **hide nutrition**: rejected (Chris, 6 Dec) in favour of a re-estimate.
- **Copies deleted with the original**: rejected (Chris, 6 Dec) — people would lose their edited versions.

## Notes

- **6 Dec 2026:** built in five PRs — (a) this ADR; (b) edit and replace for the uploader (migration 20261206000003); (c) private copies and the new read policies (20261206000004); (d) nutrition re-estimate, `estimate-nutrition` (20261206000005); (e) Reparse: a warning before replacing edits, no Reparse on copies, and parse-recipe clears `edited_at` / `edited_by`.
- **16 Dec 2026:** steps became editable (docs/adr/0028): `save_recipe_edit` takes the steps, step photos follow their step, and a copy keeps a list of the original's photo ids (`recipes.step_photo_ids`) instead of file paths, so the own-folder rule of this ADR still holds.
