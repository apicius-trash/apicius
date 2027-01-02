# 0039. Dish history: where a dish comes from, from Wikipedia

- Status: Proposed (Chris decided 1 Jan 2027; David to review)
- Date: 2027-01-01
- Deciders: Chris
- Related: ADR 0016 (prompt injection, plain text), ADR 0020 (share links), ADR 0038 (dish ideas)

## Context

Chris wants each recipe to show a short history of the dish and its origins, when there is one. An AI writing this from memory invents dates and names. Gemini's Google Search grounding is used for recipe links on the food map, but Google's Gemini API terms do not allow grounded results to be stored, or shown to anyone but the person who asked, so it can't fill a field everyone sees.

## Decision

1. **Wikipedia is the only source.** Gemini names the well-known dish behind a recipe and its English Wikipedia article; our server fetches that article; Gemini writes two or three sentences from that article, and nothing else (point 10 says which parts it reads).
2. **A variation shows the known dish** and says which ("About tacos" on a beef taco bowl). A recipe with no known dish behind it has no history, and nothing is shown.
3. **Checks before anything is stored** (`supabase/functions/_shared/dishHistory.ts`): the page exists, is not a list of meanings and is on en.wikipedia.org; the text is plain, 40 to 600 characters, and every number in it is in the article. A text that fails is dropped.
4. **Stored on the recipe** as `recipes.dish_history` (`dish`, `text`, `title`, `url`) with `dish_history_checked_at`. Recipes with the same dish and region reuse the same text, so each is looked up once.
5. **New recipes** are looked up by parse-recipe after the recipe is ready, so adding one is not slower and a failed lookup changes nothing. **Older recipes** are done by an admin from the Review uploads page (`backfill-dish-history`), where the histories can also be read and a wrong one removed. Reparsing looks the dish up again.
6. **Shown** folded under the title ("About tacos"), in the app and on share links, with a link to the article and its license (Wikipedia text is CC BY-SA 4.0, so what is written from it is offered under the same license).
7. **Wikipedia's rules for apps:** requests come from our server with a User-Agent that names the app, one at a time.
8. **Two pull requests:** (a) this ADR, the tested code, the columns, the lookup, the Review page section; (b) the line on the recipe and the share link.
9. **The recipe's own country first** (added 1 Jan, after Chris saw the general history on a Bulgarian lentil soup). If that country's version has its own article, that one is used (bob chorba). If not, the general article is read for what it says about that country, and the line says "About Bulgarian lentil soup". If it says nothing, the general history shows under the general name; nothing is guessed.
10. **Side dishes count, and more of the article is read** (added 1 Jan, after Collard Greens had no history). A side, vegetable dish, salad or sauce counts when it is the recipe itself. Gemini gets the introduction, then the sections on history and the name, then the other sections while there is room; not the sources, links or nutrition.
11. **The Apicius cookbook is never dated.** Wikipedia's articles disagree (1st, or 4th to 5th century), and the number check can't see that, so a text that dates it is refused.

## Consequences

- Google sees a recipe's name, original name and cuisine, and public Wikipedia text. Wikipedia sees an article title from our server. Nothing about a person is sent to either.
- The number check catches invented years, not every mistake, and not a mistake in the article itself. Gemini can still pick the wrong dish or misread the article, which is why an admin can read and remove histories and every one links to its source.
- Many everyday recipes will show nothing.
- Wikipedia articles change; a stored history does not, until the recipe is reparsed.
- Two columns and one Edge Function (`backfill-dish-history`), deployed in both workflows. No new processor.

## Alternatives considered

- **Gemini from memory:** rejected, it makes up dates.
- **Gemini with Google Search:** rejected, its results may not be stored or shown to others.
- **Showing the article's own text:** allowed with credit, but introductions describe the dish more than its origin and are long.
- **A table with one row per dish:** cleaner than repeating the text, but private copies, share links and the recipe page already carry recipe columns along without extra work.
