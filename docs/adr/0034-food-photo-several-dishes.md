# 0034. Food map: a photo of several plates gets one dish per plate

- Status: Accepted (Chris decided what it does, 12 Dec 2026; design written 18 Dec 2026; David agreed 18 Dec 2026; built in 6 pull requests the same day)
- Date: 2026-12-18
- Deciders: Chris
- Related: ADR 0012 (food map, point 6 and the F3 notes), ADR 0017 (upload checks), `supabase/functions/suggest-dish/index.ts`, `supabase/functions/find-recipes/index.ts`, `supabase/functions/_shared/dishes.ts`, `src/lib/foodDishes.js`

## Context

A food photo has one dish today: `food_photos.dish_name`, `dish_cuisine`, `dish_country` and `dish_from` (`suggestion`, `own` or `ai`). `suggest-dish` sends the 400 px thumbnail to Gemini, which is asked for "the dish" and returns the 3 most likely alternatives for it; they are saved in `food_photo_dish_suggestions` (one row per photo, `suggestions` an array of at most 3) and the top one is set as an "AI estimate". A table with several plates gets one name, usually the most prominent plate.

Chris's decisions (12 Dec 2026):

- A photo of several plates gets **one dish per plate**, each with **its own alternatives**.
- The AI tags **every plate it sees** as an "AI estimate", up to **about 6** plates.
- The owner can **change, remove or add** a plate's dish.
- Extra dishes show **everywhere the dish shows today**: the photo sheet, the map's place panel, "Find recipes" (once per dish) and the profile photo list.

What reads the dish today (about 15 places): the Food photos card, `DishSection`, `FindRecipesSection`, `RecipePhotoStrip`, the map page and its tiles (`src/lib/foodMap.js`), the profile page, `find-recipes`, `suggest-dish`, and the queries in `useFoodPhotos`, `useFoodMap`, `useRecipePhotos` and `useProfile`.

## Decision

1. **Plate 1 stays where it is; plates 2 to 6 get a new table.** `food_photos.dish_*` keeps holding the first plate (the one Gemini lists first: the most prominent). A new table `food_photo_extra_dishes` holds the others: `photo_id`, `position` (2 to 6), `dish_name` (1–80), `dish_cuisine` (≤40), `dish_country` (≤60), `dish_from` (`suggestion`, `own`, `ai`), with the same limits and the same "name and source go together" check as `food_photos`. One row per photo and position. Everything that reads one dish keeps working unchanged (map titles, tiles, Find recipes, profile list); the places that should show every plate read the extra rows too.
2. **At most 6 plates in all** (1 + 5). The AI never adds more; the owner can't add past 6.
3. **Same visibility as the photo, no new data.** Rows follow the photo's access exactly: readable by whoever can read the photo (the policy asks `food_photos`, which already applies owner, friends, group and the upload-check rules), never by anyone else, deleted with the photo and with the account. Nobody writes the table directly: the owner changes it through functions (`SECURITY DEFINER`, owner only, same input checks as `set_food_photo_dish`), the `suggest-dish` function (service role) adds AI rows. The table gets RLS and its policies in the same migration.
4. **Suggestions per plate.** `food_photo_dish_suggestions` gets a column `extra_suggestions` (jsonb array, at most 5 entries, each an array of at most 3 suggestions) next to the existing `suggestions` (plate 1's alternatives). The owner sees them only, as today, and they are deleted when the photo's dishes are chosen.
5. **Gemini is asked for plates.** The reply shape becomes `{"not_food", "content_ok", "personal_data", "plates": [{"dishes": [up to 3 alternatives]}]}`, most prominent plate first, at most 6 plates, one plate per separately served dish or drink (a bowl of rice and a curry served side by side are two). The check function also accepts the old shape (`dishes` at the top) as a single plate, so a reply in the old shape, or saved suggestions from before, keep working. Same thumbnail (400 px), same safety and personal-data checks, same daily limit (one call per photo, however many plates), still no Google Search grounding.
6. **AI tags and the owner's choices.** The most likely alternative of each plate becomes that plate's dish as `ai`. Running suggestions again replaces only the `ai` rows: a plate the owner kept (`suggestion`), typed (`own`) or removed stays as they left it, and a removed plate is not added back by the AI. If the owner removes plate 1, plate 2 moves up into `food_photos.dish_*`, and the rest move up one position.
7. **Find recipes per dish.** `find-recipes` takes a photo and a position (1 to 6), reads that plate's dish and searches for it as today; the sheet shows one "Recipes for …" section per plate. Each search counts toward the existing daily limit.
8. **Existing photos.** Nothing is backfilled: they keep their one dish. The photo sheet offers "Look for more dishes" (the existing "suggest again", which now reads every plate); it is run on request, within the daily limit, never automatically across all photos.
9. **Built in steps**, each its own PR: this ADR; pure helpers and tests (reply check, labels, promotion when plate 1 is removed); migration; `suggest-dish` and its prompt; photo sheet UI (change, remove, add); the other places that show dishes; docs and privacy text.

## Consequences

- Photos with one plate behave exactly as today, and no existing row changes.
- "Plate 1" is stored differently from plates 2 to 6, so the code that lists all of a photo's dishes goes through one helper (`photoDishes(photo)` in `src/lib/foodDishes.js`) instead of reading columns in each place.
- A 400 px thumbnail with six plates gives Gemini little to work with per plate; small or crowded plates may be missed or named wrongly. The owner can fix any plate, and "Look for more dishes" runs again. If it is too weak, a larger thumbnail is a separate decision (more data to Gemini, ADR 0012 point 6).
- The privacy policy and record of processing say "the dish" in a few places and need "dishes"; the DPIA (`docs/privacy/dpia-food-map.md`) gets a note. No new processor, no new kind of data: the same thumbnail goes to Gemini and the extra names are the same kind of text as today's dish.

## Alternatives considered

- **One new table for every plate, `dish_*` columns dropped.** Cleaner model (all plates equal), but about 15 places and `find-recipes` change at once, every existing photo is backfilled, and a mistake touches photos that only have one dish. Rejected for now; it can still be done later, since plate 1 is one helper away.
- **A jsonb array of dishes on `food_photos`.** Fewer tables, but the length and text limits can't be checked per dish by the database, and RLS and search on a dish become awkward.
- **AI tags only the main plate; the owner adds the rest.** Cheap, but not what Chris asked: he wants every plate tagged, so the owner only corrects.

## Open questions for David

- Is "plate 1 in `food_photos`, the rest in a new table" acceptable, or would you rather have the single-table design above?
- Is 6 plates the right cap, given the thumbnail size?

## Notes

- **2026-12-18 (helpers):** point 6 refined. Nothing remembers a removed plate, so asking for more dishes again can bring one back. What suggestions do (`planDishes` in `_shared/dishes.ts`): the owner's dishes (`own`, `suggestion`) stay, in their order, and come first; the old AI estimates are dropped; each plate's top alternative follows as a new AI estimate, skipping a dish already in the list (two plates with the same dish are listed once); at most 6 in all, positions 1, 2, 3… with no gaps. The first run on a photo is automatic, so nothing the owner removed is affected; later runs only happen when the owner asks.
- **2026-12-18 (suggest-dish):** `suggest-dish` now asks Gemini for every plate and saves the dishes and the alternatives together through `set_food_photo_dishes` (`dishPlan` in `_shared/dishes.ts`). Alternatives are lined up with the dishes: an AI estimate gets those of its own plate; a dish the owner chose or typed gets those of the plate that lists it, if any. When Gemini finds a single plate and the photo already has a dish of the owner's, that plate is taken to be the owner's dish: "Suggest again" offers new alternatives for it and adds no second dish. With several plates, a dish the owner typed that Gemini does not list can still end up next to Gemini's own guess for that plate; the owner removes the extra one.
