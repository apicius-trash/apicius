# 0031. Menus: a named set of recipes, shared with a link

- Status: Accepted (Chris decided 17 Dec 2026; David agreed 25 Dec 2026)
- Date: 2026-12-17
- Deciders: Chris
- Related: ADR 0001 (households), ADR 0018 (courses), ADR 0020 (share links, reused here), ADR 0029 (swap options on links), ADR 0032 (link previews), `docs/database.md`

## Context

A recipe can be shared with a link (ADR 0020), but a dinner is usually several recipes: a starter, a main, a dessert. Chris wants to build a menu (for a family dinner, a party or any event), put several recipes on it, and share the whole menu the way a single recipe is shared (16 and 17 Dec).

The pieces that exist: recipes with a course (ADR 0018, one of Starters, Mains, Sides, Desserts, Baked goods, Breakfast, Soups, Drinks, Sauces, Other); households that own shared data and the shopping list (`household_recipe_picks`, ADR 0001; "This week's recipes" is a saved copy of those picks, `household_week_recipes`); public link pages that read through an Edge Function with a whitelist (ADR 0020).

## Decision

1. **A menu is a named, ordered list of recipes**, each with a course (Chris, 17 Dec). A menu has a name (1–80 characters), an optional note (up to 500), and a guest count ("Serves N", 1–100). At most 20 menus per household and 30 recipes per menu; a recipe can be on several menus, once on each.
2. **A menu belongs to the household** (Chris, 17 Dec): every member sees it and can edit it, like the shopping list. It is not shared with friends in the app yet; only a link (point 5). Friends and groups can come later.
3. **Any recipe you can open may go on a menu** (Chris, 17 Dec), the same rule as a recipe link (ADR 0020 point 2): ready, owner not suspended, a private copy only if you may read it. Each entry's course starts as the recipe's own course and can be changed for this menu (a soup can be the starter). A recipe that is later held back, reported, removed or whose owner is suspended drops off the shared menu; a menu with no recipe left to show is unavailable.
4. **The guest count scales every recipe** (Chris, 17 Dec): on the menu page and on a shared page. The visitor can change it in the browser; nothing is saved.
5. **Share with a link** (Chris, 17 Dec). The link works like a recipe link (ADR 0020): `/m/<token>`, 64 random hex characters, 30 days, can be stopped, never guessable or indexed (`noindex`, `no-referrer`, rate limited per address). Unlike recipe links there is **one active link per menu**, not per person, because the menu belongs to the household: any member can create or stop it. At most 20 new menu links per person per 24 hours.
6. **What a visitor sees:** the menu page shows the menu's name and note, the guest count and the recipes in order, grouped by course, each as a card with its cover photo, name and time. Tapping a card opens the full recipe at `/m/<token>/<n>` with scaling, units, colored steps and saved swap options, exactly like a single shared recipe (ADR 0020, 0029), starting at the menu's guest count. Visitors never get a link to the recipe itself, so one menu link opens only the recipes on that menu. Never the household's name, who edited the menu, and the sharer's name only as a first name in the join box (25 Dec 2026, ADR 0020), the PDF, other photos, comments or other menus. The "ask for an invite" form is on the menu page too (same rules and limits as ADR 0020 point 7).
7. **"Add to shopping list" button** on a menu: puts every recipe of the menu into the household's picks (`household_recipe_picks`) with the menu's guest count as servings; a recipe already picked keeps its row and gets the menu's servings. It does not touch "This week's recipes": that set is still saved from the picks on the Shopping tab (`save_week_recipes`). (Chris asked for "the week's recipes"; the picks are what feeds the shopping list, so that is the button's target.)
8. **Database** (one migration, RLS in the same file): `menus` (household, name, note, guests, created_by, created_at, updated_at), `menu_recipes` (menu, recipe, course, position; primary key menu + recipe), `menu_links` (token, menu, created_by, created_at, expires_at, revoked_at; one active per menu). Household members read and write menus and entries (`private.is_household_member`); the list is saved atomically by `save_menu(...)` which checks every recipe can be opened. Links are made and stopped only through `create_menu_link` and `revoke_menu_link`; household members read their menus' links (so any member can copy or stop one) and nobody else does; the public pages go through the service role. Deleting a menu, its household, or a recipe removes the matching rows (CASCADE); a deleted person's links go with them, their menus stay with the household. Ended links are deleted 30 days after they end by the existing nightly purge.
9. **One public function**, `shared-menu`: `{ token }` returns the menu page, `{ token, item }` returns one recipe through the existing public recipe view (the whitelist in `_shared/sharedRecipe.ts` is reused, so its tests and the swap options come along). It runs without login, deployed with `--no-verify-jwt`, with a deploy line in **both** functions workflows. `invite-from-link` accepts a menu token as well as a recipe token.
10. **Privacy:** a menu's name and note are text people type, shown to anyone with the link, so the Share panel says so and the sharer is responsible (the terms already say this for recipe links; the terms version does not change, Chris and David to confirm). The privacy page and the record of processing get a row for menus, their links and the household's access; visitor data is as in ADR 0020. No new processor.
11. **Built in steps**, each its own PR: (a) this ADR; (b) tested pure code (course order, guest scaling, shopping-list servings, the public menu whitelist); (c) migration; (d) `shared-menu`, `invite-from-link` change, deploy lines; (e) menus in the app (create, add recipes, order, courses, guests, add to shopping list); (f) the public menu page and the link section; (g) privacy page, record of processing, `docs/database.md`, README. Chat-app previews for `/m/` links (ADR 0032) are a later step.

## Consequences

- Every household member can change or stop a menu link, so a menu link can be ended by someone other than whoever made it.
- A shared menu shows other people's recipes to anyone with the link, the same exposure Chris accepted for recipe links (ADR 0020, 12 Dec).
- Editing a recipe's steps, or removing it, changes what a shared menu shows at once; the link follows the recipe, not a copy of it.
- `/m/` links get no chat preview until ADR 0032 is extended; they show the plain Apicius card.
- New tables and one more public function, so more to keep right; the recipe whitelist and its tests are reused to keep that small.

## Alternatives considered

- **A plain, unordered list without courses:** rejected (Chris, 17 Dec); a dinner has an order.
- **Everything on one long page for the visitor:** rejected (Chris, 17 Dec); a list of cards that open the recipe is easier to read and print per dish.
- **A separate link per recipe on the menu:** many tokens to make, stop and expire; one menu link is simpler to hand out and to end.
- **Menus private to one person:** rejected (Chris, 17 Dec); the household cooks and shops together.
- **Share menus with friends and groups in the app in the first version:** left for later; links cover people outside and inside the app.
- **A PDF of the whole menu:** possible later; not needed to share.
