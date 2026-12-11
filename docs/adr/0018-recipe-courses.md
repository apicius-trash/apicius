# 0018. Recipe courses: Gemini sets one course, the owner can change it

- Status: Accepted (Chris, 11 Dec 2026)
- Date: 2026-12-11
- Deciders: Chris
- Related: ADR 0015 (recipe editing), migration 20261211000001

## Context

The catalogue can be filtered by ingredient, equipment and owner, but not by what kind of dish a recipe is. People want to find "a dessert" or "a soup" without searching by name.

## Decision

- Every recipe has at most one **course**: Starters, Mains, Sides, Desserts, Baked goods, Breakfast, Soups, Drinks, Sauces or Other (`recipes.course`, a text column with a CHECK on those ten values; NULL means not set).
- **Gemini sets it** when it reads a recipe, as one more field in the `parse-recipe` reply, cleaned by `cleanCourse` like the protein source: a value that is not one of the ten is dropped and never fails the parse.
- **The owner can change it** in the recipe edit sheet (a Course dropdown), saved with `set_recipe_course()` (owner or admin only; recipes has no client UPDATE policy). A private copy gets the course the editor chose.
- **Recipes added earlier** get one from the admin-only `backfill-courses` Edge Function: up to 25 ready recipes without a course per call, Gemini sees each one's name and first 12 ingredients and nothing else, and an admin runs it from Recipe courses on the Review uploads page until none are left. A recipe Gemini cannot place stays empty.
- The catalogue shows **Course filter chips** next to the equipment chips; choosing several shows recipes with any of them (a recipe has only one course). The course is not shown on the card.

## Consequences

- One more column and one more field in the parse prompt; no new processor and no personal data (the backfill sends recipe names and ingredients only).
- A reparse sets the course again from Gemini, replacing a change the owner made.
- Recipes with no course show under no chip; the chips list only courses in use.
- Copies made before this change have no course until their owner sets one.

## Alternatives considered

- **Keyword rules in the app** (like equipment tags): free, but a recipe called "Grandma's Sunday Special" has no keyword, and the owner could not correct it.
- **Several courses per recipe:** more flexible, but a harder editor and filter for little gain.
- **Courses for food photos too:** the dish name is only a Gemini estimate; left out for now.
