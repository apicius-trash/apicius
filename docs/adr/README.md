# Architecture decision records

Short records of decisions that are expensive to reverse. One file per decision, numbered in order. A record is never edited after it is accepted; a later record supersedes it instead.

| # | Decision | Status |
|---|---|---|
| [0001](0001-household-ownership.md) | Households own shopping data, not individual users | Accepted (retailer-account rule superseded by 0006) |
| [0002](0002-private-schema.md) | Integration data lives in a `private` schema the API does not expose | Accepted |
| [0003](0003-retailer-token-handling.md) | Retailer tokens: single-flight refresh and envelope encryption | Accepted |
| [0004](0004-retailer-adapter.md) | All retailer calls go through one adapter | Accepted |
| [0005](0005-incremental-rollout.md) | Roll out the AH weekly shop in small, reversible steps | Accepted |
| [0006](0006-one-account-per-retailer.md) | One account per retailer per household | Accepted |
| [0007](0007-access-tokens-never-stored.md) | Retailer access tokens are never stored | Accepted |
| [0008](0008-social-on-shared-catalogue.md) | Social is built on the shared recipe catalogue | Accepted |
| [0009](0009-recipes-from-links.md) | Recipes can be imported from a web link | Accepted |
| [0010](0010-protein-swaps.md) | Protein swaps: vegetarian, meat, or half and half (extended by 0027) | Accepted |
| [0011](0011-social-groups.md) | Social groups: friends only, the creator manages, members see each other | Accepted |
| [0012](0012-food-map.md) | Food map: uploaded food photos on a map (city-level by default), dishes recognised by Gemini, recipes suggested | Accepted |
| [0013](0013-cookbook-photos.md) | Cookbook photos: add a recipe from up to 4 photos of cookbook pages, read by Gemini, shared like PDFs | Accepted |
| [0014](0014-cooked-counts.md) | Cooked counts and ratings: notice a likely cook on the recipe page, ask later (Yes / No, optional stars and comment), show totals | Accepted |
| [0015](0015-recipe-editing.md) | Recipe editing: name, ingredients and times; the uploader replaces or copies, others edit a private copy; nutrition re-estimated; Reparse replaces edits | Accepted |
| [0016](0016-prompt-injection.md) | Prompt injection: Gemini output is untrusted input, cleaned in code before it is stored (known fields, limits, no links or markup); covers only from the recipe's own site | Proposed |
| [0017](0017-moderating-uploads.md) | Moderating uploads: Gemini checks, reports, admin review, suspension, personal-data rules | Accepted |
| [0018](0018-recipe-courses.md) | Recipe courses: Gemini sets one, the owner can change it, admin backfill | Accepted |
| [0019](0019-ingredient-order-and-prep.md) | Ingredients in order of use with prep notes; admin backfill for older recipes | Accepted |
| [0020](0020-share-links.md) | Share a recipe with a link for people outside the app; visitors join by invite | Proposed |
| [0021](0021-profile-pages.md) | Profile pages: any member can open a person's page; it shows only what the viewer may already see, with no settings | Proposed |
| [0022](0022-i-cooked-this.md) | "I cooked this": a button that logs a cook (counts as Yes) with a rating, a comment and up to 3 checked recipe-only photos | Proposed |
| [0023](0023-email-sign-in.md) | Sign in with an emailed one-time code for people without a Google account; still invite-only | Proposed |
| [0024](0024-staples-count-orders.md) | Staples count orders, not calendar weeks: cadence and bonus stock-up follow the orders actually sent | Proposed |
| [0025](0025-ingredient-colors-in-steps.md) | Ingredients in the steps are color-coded by shopping aisle, underlined, with a tap-for-amount popup; matched cautiously in the browser from the recipe's ingredient list | Proposed |
| [0026](0026-ingredient-weights.md) | Ingredient weights: Gemini estimates grams per ingredient at parse time, shown as "~120 g" in the ingredient list behind a switch that is off by default | Proposed |
| [0027](0027-vegan-swaps.md) | Vegan swaps: meat, vegetarian and vegan, for everyone or any two half and half; the stricter diet decides shared ingredients such as stock | Proposed |
| [0028](0028-recipe-step-editing.md) | Editing recipe steps: reword, add, remove and reorder, with step photos following their step; swap options are reset | Proposed |
| [0029](0029-swap-options-on-share-links.md) | Protein and vegan swap options on a shared link: visitors switch between saved options, the sharer can create missing ones | Proposed |
| [0031](0031-menus.md) | Menus: a named, ordered set of recipes owned by the household, scaled by a guest count and shared with a link | Accepted |
| [0032](0032-link-previews.md) | Name and photo in the preview of a share link (recipes, and menus with a collage): a Vercel function fills in the page's preview tags and serves a small stable image | Accepted |
| [0033](0033-menu-cook-plan.md) | Cooking a whole menu: one combined prep list, a measure-out list, an optional timeline to a serving time and the steps per recipe, with a swap per recipe, in the app and on the link page | Accepted |
| [0034](0034-food-photo-several-dishes.md) | Food map: a photo of several plates gets one dish per plate (first plate stays on the photo, the others in a new table) | Accepted |
| [0035](0035-food-photo-comments.md) | Food map: comments on photos (one flat list, edit, report, in-app alert) | Accepted |
| [0036](0036-recipe-from-video.md) | Recipes from an uploaded cooking video: Gemini reads the video, guessed amounts show as estimates, the video is deleted after parsing | Accepted |
| [0037](0037-pantry-photo.md) | Pantry photo: up to 5 photos of what is at home, never stored, Gemini lists the food and the names become editable ingredient chips for "What I have" | Proposed |
| [0038](0038-dish-ideas.md) | Dish ideas: Gemini suggests dish names to search for from the ingredients at home, plus links to the sources used most in Apicius | Proposed |
| [0039](0039-dish-history.md) | Dish history: two or three sentences on where a dish comes from, written by Gemini from its Wikipedia article only, stored on the recipe with a link | Proposed |
| [0040](0040-cooking-techniques.md) | Cooking techniques: twelve words from the recipe steps explained with drawings, in a small panel and on a Techniques page, from university and culinary school sources | Proposed |

Design context: the AH Weekly Shop high-level design and the API spike findings in `spike/ah-api/FINDINGS.md`.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD
- Deciders: first names

## Context
What forces the decision.

## Decision
What we will do.

## Consequences
What gets easier, what gets harder, what we must now do.

## Alternatives considered
What we rejected and why.
```
