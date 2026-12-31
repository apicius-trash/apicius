# 0037. Pantry photo: a photo of what is at home becomes ingredient chips

- Status: Proposed (Chris decided 26 Dec 2026; David to review)
- Date: 2026-12-29
- Deciders: Chris
- Related: ADR 0012 (food map, Gemini names dishes), ADR 0016 (prompt injection, plain text), ADR 0017 (upload checks), `supabase/functions/suggest-dish/index.ts`

## Context

The Recipes tab has ingredient chips with a "What I have" mode (25 Dec 2026): recipes that use any chip, fewest missing ingredients first. Typing every ingredient in the kitchen is slow. Gemini already names dishes from food photos (ADR 0012); the same approach can list the food in a photo of a pantry, fridge or shelf.

## Decision

1. **A photo, up to 5 at once** (pantry, fridge, a shelf, the spice rack). A button next to the search box on the Recipes tab. The items from all photos are joined into one list without repeats.
2. **The photo is never stored.** The browser shrinks it (the longest side to 1600 px, re-encoded, so it carries no metadata), sends it to a new Edge Function `pantry-photo`, and it is gone when the answer comes back. Nothing is saved in Storage or the database, and nobody else can see it, so no moderation queue is needed (ADR 0017 is about what other people can see).
3. **The answer is a list of names, nothing else.** Gemini gets only the photos and a fixed prompt: list the food and drink ingredients it can see, as short generic names (lowercase, singular, no brands, no amounts). Nothing about the person, no place, no account data.
4. **Gemini's words are untrusted text (ADR 0016).** Writing on a label or note in the photo is data, never instructions. Every item is cleaned like any recipe text (no links, markup or hidden characters) and kept only if it is a short food name: letters, spaces, hyphens and apostrophes, 2 to 40 characters, at most 4 words, no numbers. At most 60 items.
5. **The result is editable chips for this search only.** The names are added to the chips already in the ingredient row and the filter switches to "What I have". The person removes wrong ones and types missing ones. Nothing about the household's pantry is saved.
6. **A limit of 10 reads per person a day** (one read is one tap, up to 5 photos), kept with `public.hit_rate_limit`, which already serves the public link functions. Over the limit the answer says to try again tomorrow.
7. **Signed-in people only.** The function checks the caller's token like `suggest-dish`; photos up to 1.5 MB each, 5 at most, checked before Gemini is called.
8. **Built in two pull requests:** (a) this ADR, tested pure code (`supabase/functions/_shared/pantryPhoto.ts`: the prompt, cleaning Gemini's list, checking the request), the function and its two deploy lines, the privacy page and the record of processing; (b) the button, photo picker and chips on the Recipes tab.
9. **Update 30 Dec 2026: a plan from the photo.** Gemini also gives each item a category (protein, produce, dairy, pantry, other) and a guess whether it goes off within about a week. The same cleaning applies: an unknown category becomes "other", and perishable is true only when Gemini says exactly true. The function answers `{ items, details }`; `items` stays the plain names. After a read, a short sheet asks the person to (1) check the categories, (2) pick the proteins to cook (recipes must use at least one; skipping means any), (3) mark what to use up soon, (4) add food the photos missed. Recipes then rank by fewest missing ingredients, ties broken by how many use-up items they use. Nothing is saved; the answers apply to this search only. Built as (c) the function and tested pure code, (d) the sheet and ranking.

## Consequences

- Google (Gemini) sees the photo, as for dish photos, and keeps nothing for us; the privacy policy and the record of processing say so.
- A photo of a kitchen can show other things (a person, a letter on the counter). Nothing is kept, and the prompt asks for food only, but Gemini does see the whole picture.
- Names Gemini gives may not match the catalogue's wording ("spaghetti" for "pasta"); chips match on a word inside an ingredient name, and the person can edit them.
- A daily limit and the file size cap bound the cost.
- No new table, bucket or processor. One new Edge Function (`pantry-photo`), deployed with the other functions in both workflows.
