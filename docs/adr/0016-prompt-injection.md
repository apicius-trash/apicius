# 0016. Prompt injection: Gemini output is untrusted input, and a tricked model can do little

- Status: Proposed
- Date: 2026-12-06
- Deciders: Chris, David
- Related: ADR 0008 (shared catalogue), ADR 0009 (links, `safeFetch`), ADR 0013 (cookbook photos), ADR 0015 (recipe editing, `save_recipe_edit`)

## Context

Every recipe in the shared catalogue is written by Gemini reading something a user supplied, and everyone signed in sees the result (ADR 0008). Swap suggestions, nutrition estimates and dish names on food photos are also Gemini's words.

Anything Gemini reads can carry instructions aimed at it ("ignore the above and …"), visible or hidden: white or tiny text, page metadata, text in a photo. This is **prompt injection**. No prompt or setting makes a model reliably immune to it, so the design must not depend on Gemini obeying us. The aim is that **a tricked Gemini can do little**, whichever way the recipe came in:

| How a recipe is added | Where an instruction can hide | What Gemini reads |
|---|---|---|
| PDF | Text in the document, including hidden text | The PDF |
| Link, page fetched by us (`safeFetch`, ADR 0009) | Text on the page, including hidden text | The page's recipe data or text |
| Link, read by Gemini (`url_context`, sites that refuse our server) | Anything on the page | The page, fetched by Google |
| Cookbook photos (ADR 0013) | Text printed or written in the photos | The photos |
| Food photos (ADR 0012, `suggest-dish`) | Text in the photo | The photo's thumbnail |

All recipe routes end in one Gemini reply that `parse-recipe` turns into one saved recipe, so the protections sit on that reply, not on each route.

A tricked model's reach is small to begin with: Gemini has no database access, no keys and no tools on uploads (when it reads a link itself, `url_context` runs on Google's servers, not ours). It can only shape its reply. What it could try to do with that reply, and what stops it:

| An injected instruction tries to … | What stops it |
|---|---|
| read or change the database, or reach keys | Gemini has neither; only our code writes, and only to this recipe |
| make our server fetch an internal address | No tools on uploads; `url_context` runs at Google; our own fetches go through `safeFetch` |
| set fields like `status` or `uploaded_by` | Only known fields are kept (rule 2) |
| store a script or HTML for other users | Markup removed before storing (rule 2); text is never rendered as HTML (rule 6) |
| plant spam or phishing links | Links removed (rule 2) |
| write a wildcard name (`%`) to match, and so block, other recipes in the duplicate check | Names escaped in lookups (rule 3) |
| point the cover at an image elsewhere | Covers named by Gemini only from the recipe's own site (rule 4) |
| make the reply huge, or hide text with invisible characters | Limits and character cleaning (rule 2) |
| save a wrong, misleading or offensive recipe | **Not preventable in code**: rule 5 makes it less likely; whether content is acceptable is a moderation question, decided separately |

## Decision

1. **Every Gemini reply is untrusted input.** It is checked and cleaned in code before anything is stored, the same way form input is. This applies to every Edge Function that stores Gemini output.
2. **One shared cleaner, tested.** `supabase/functions/_shared/recipeOutput.ts` (tests in `src/tests/recipeOutput.test.js`), pure, no I/O. `parse-recipe` stores only its result, never the reply itself:
   - **known fields only**: anything else in the reply is dropped;
   - **limits**: name ≤ 120 characters, caps on the number and length of steps, ingredients and tags; too many or too long refuses the reply (`gemini_invalid_schema`);
   - **allowed values**: difficulty and protein only from their lists, otherwise null; times (0–1440 minutes, the same limit as editing) and servings (1–50) only as whole numbers in range; quantities as numbers, with fractions and decimal commas written as text read as numbers (`1/2`, `1 1/2`, `½`, `1,5`), the same forms the edit form reads;
   - **links removed, not refused** (David, 6 Dec): `http(s)://`, `www.`, `javascript:` and `data:` addresses are cut out of every text field and the rest is kept. Recipes legitimately mention other pages, and a link is never needed in stored recipe text (the recipe's own link is `source_url`, checked separately);
   - **markup removed**: `<script>` / `<style>` blocks with their contents, other tags keeping their text, HTML comments. Plain `<` and `>` ("< 5 minutes") stay;
   - **invisible characters removed**: control characters and text-direction overrides;
   - a field left empty becomes null, an empty step or ingredient is dropped, an empty name refuses the reply;
   - the cookbook title read from photos is cleaned the same way (`cleanText` in `cleanCookbookSource`).
3. **Model text is never a query pattern.** Names are escaped in `like` / `ilike` lookups (`escapeLike`); asterisks are removed from names because the API also reads `*` as a wildcard.
4. **A cover address from Gemini must be on the recipe's own site** (`sameSiteImage`): https, same host or a subdomain of the same site (`.co.uk`-style endings count as one). Otherwise no automatic cover; the uploader can add one (`set_recipe_cover`).
5. **Instructions and content are kept apart.** A `system_instruction` tells Gemini that the document is data, that instructions inside it are to be ignored, and that no field holds web addresses, HTML or code. Later, `response_schema` fixes the reply's shape where JSON mode is available (not with `url_context`, where rule 2 is the guard).
6. **Recipe and comment text is never rendered as HTML** (no `dangerouslySetInnerHTML`). The only stored links the app renders are https-checked ones like `source_url`. The one piece of HTML shown is Google's Search Suggestions in `find-recipes`, which the Gemini API terms require: it is shown in a sandboxed frame with scripts off.
7. **Text people type follows the same rule**, or typing would be the way around the cleaner. Fields that Gemini writes and people can also change (recipe name, ingredients, cookbook title, dish name, cuisine and country on food photos) are handled in two ways (David, 6 Dec). **Invisible characters are removed silently** (`tidyTyped`): text pasted from websites or Word often carries them, nobody can see them, and refusing them would punish normal use. **Links and markup are refused with a message** (`isPlainText`), so nobody's visible words are changed without them seeing it. The database refuses all three too (check constraints, migration 20261206000006), whichever function writes them; text from the app never trips it, because the invisible characters are already gone. `cleanText` output always passes `isPlainText` (tested), so Gemini's cleaned text never trips the constraints.
8. **Every Gemini feature that keeps or shows Gemini's words uses the cleaner**: swap suggestions (`checkSwapOptions`) and dish names on food photos (`checkDishSuggestions`), seen by others. Not needed for nutrition estimates (numbers only, `checkNutrition`) or recipe search (`find-recipes`: page titles come from Google Search, not Gemini's wording, are shown only to the person searching, and are not stored).
9. **Built in one PR**: rules 1–8. Later, as a refinement: `response_schema` for `parse-recipe`, tried on preview with real uploads.

## Consequences

- **What a successful injection can still do** is produce a wrong, misleading or junk recipe. It cannot plant links, markup or extra fields, block other uploads, or reach our systems.
- **Some genuine content is lost**: a link inside a step disappears ("recipe at ).") and a site that serves its photos from another domain gets no automatic cover when Gemini reads the page itself. Both are visible to the uploader and fixable by hand (editing, ADR 0015; `set_recipe_cover`).
- **Typed text with a link is refused** in recipe edits, the cookbook title and dish names; the message says what to remove.
- **Existing rows are not re-checked** (the constraints are `NOT VALID`); they are validated in a later migration once preview and production show none break the rule. Until then, copying an old recipe whose text breaks the rule fails.
- **The browser check and the database pattern must stay in step**: a change to `isPlainText` needs the same change in a migration.
- **A new parsed field must be added to the cleaner**, or it is dropped on save; a new field people can type that others see gets a plain-text constraint.
- **No new processor**, no privacy page change: plain code and the Gemini calls that already happen.

## Alternatives considered

- **Refuse any reply containing a link**: rejected (David, 6 Dec). Recipes commonly point to other pages; refusing would fail good uploads for something we can remove.
- **Escape HTML before storing** (`<` saved as `&lt;`): React already escapes at display, so users would see `&lt;` on screen. Removing tags keeps stored text plain and readable everywhere.
- **A second Gemini call to judge whether the first was tricked**: doubles cost and time, and can be tricked the same way.
- **An allow-list of cover image domains**: constant upkeep as sites change CDNs; the same-site rule needs none.
- **Clean typed links and markup silently, like Gemini's**: people would see their words changed after saving without knowing why; a message asking them to remove the link is clearer.
- **Refuse invisible characters in typed text with a message**: rejected (David, 6 Dec). Pasting from websites and Word brings them in all the time, and people can't see what to remove.
- **Check typed text only in the database functions**: they are redefined as features grow (`save_recipe_edit` already has two versions), and each new one would have to remember; a constraint on the column covers every writer.
