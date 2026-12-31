# 0038. Dish ideas: dish names to search for, from the ingredients at home

- Status: Proposed (Chris decided 30 Dec 2026; David to review)
- Date: 2026-12-30
- Deciders: Chris
- Related: ADR 0037 (pantry photo and planner), ADR 0012 (food map, `find-recipes` links to recipe pages), ADR 0016 (prompt injection, plain text), ADR 0009 (recipes from links)

## Context

After a pantry photo the person has ingredient chips, a protein and items to use up (ADR 0037). Apicius only has the recipes people uploaded, so a short list can be empty or boring. Gemini can suggest well-known dishes to look for, and the app can point to the recipe sources people already use here.

## Decision

1. **A "Get dish ideas" button in the plan line** under the search box, shown in "What I have" mode when there are chips. Nothing is asked until it is tapped.
2. **A new Edge Function `suggest-dishes`.** POST `{ ingredients, proteins, useUp }` → `{ dishes }` (8 short names). Gemini gets only those names and a fixed prompt, no web search, nothing about the person.
3. **Gemini's words are untrusted text (ADR 0016).** The ingredient names sent in are cleaned the same way (short food names, at most 60), and every dish is cleaned like any recipe text and kept only if it is a short name: letters, spaces, hyphens and apostrophes, 3 to 50 characters, at most 6 words, no numbers. At most 8.
4. **Nothing is stored.** Not the ingredients, not the dishes. Logs hold counts and timing only.
5. **A limit of 20 asks per person a day**, kept with `public.hit_rate_limit`. Signed-in people only (the function checks the token like `pantry-photo`).
6. **Tapping a dish searches the catalogue.** The name goes into the search box (recipes by name and course), so the person sees what Apicius already has.
7. **Source links.** Below the dishes, buttons for the five sources used most in Apicius. A source is the recipe's source name, else the host of its source link, counted over the recipes the person can see (no new table). A button opens a web search for the chosen dish limited to that site, in a new tab. The app never fetches those pages (as in ADR 0012); the person opens one and imports it with the link import (ADR 0009).
8. **Built in two pull requests:** (a) this ADR, tested pure code (`supabase/functions/_shared/dishIdeas.ts`), the function and its two deploy lines, the privacy page and the record of processing; (b) the button, dish chips and source buttons on the Recipes tab.
9. **Optional choices before asking** (added 31 Dec): a cuisine (Italian, Mexican, Asian, Indian, Mediterranean, American), a time limit (20, 40 or 60 minutes) and a diet (vegetarian, vegan), shown as chip rows next to the button, each defaulting to Any. They only steer the AI: they are added to the request and the prompt, and the recipe search is unchanged. The function ignores any value not on those lists. Built in two more pull requests: the function and tested code first, then the chip rows.
10. **The choices also reach your recipes and the web links** (added 31 Dec). The time limit and diet hide recipes in the list that do not fit: time is prep plus cook, a recipe with no time is hidden while a limit is set, Vegetarian also keeps vegan recipes and Vegan keeps vegan only (a recipe with no known diet is hidden while a diet is chosen). Cuisine does not filter, since recipes have no reliable cuisine. The source buttons add the cuisine, diet and "under N minutes" to the web search. When no recipe in Apicius matches the dish, a line says so and "Find it online:" sits above the same buttons. This is client-side only; no function change.

## Consequences

- Google (Gemini) sees ingredient names and the optional cuisine, time and diet choices, nothing else; the privacy policy and the record of processing say so.
- A source button is only a search link: results are Google's, and the person leaves the app.
- Dish names are suggestions, not recipes in Apicius. No AI-written recipes are created.
- A daily limit bounds the cost.
- No new table, bucket or processor. One new Edge Function (`suggest-dishes`), deployed with the other functions in both workflows.
