# Apicius

*Less planning. More tasting.*

Apicius is a web app for collecting your recipes, planning the week and building the shopping list. It started with HelloFresh recipe cards. It's named after the oldest surviving Roman cookbook and was formerly called Hello Fresh Trash.

**Live app:** <https://apicius-trash.vercel.app/> (installable on your phone's home screen)

---

## What it does

- **Add recipes** from a HelloFresh PDF, a link to a recipe page, photos of a cookbook page, or a cooking video you saved (up to 2 minutes and 50 MB; amounts Gemini has to guess are marked `~`; the video is deleted once the recipe is made; you can pick a still from it as the cover photo). Gemini reads each one into a name, ingredients, steps and nutrition, in English; a title in another language is kept and shown in brackets under the English one (with how it sounds when it is in another script), and search finds it too. A recipe of a well-known dish gets a short "About …" history of that dish, written from its Wikipedia article and folded under the title. It also turns away anything that isn't a recipe and holds back anything inappropriate for an admin to review before anyone else sees it. Food photos and link-import images get the same check.
- **Find recipes** by ingredient, equipment, course (mains, desserts, soups…), or whose they are (all, mine, friends'). **Clear search** resets all of these in one tap. The line at the top of the page welcomes people on their first five visits, then shows a food fact or quote that does not repeat until all have been shown (add lines in `src/lib/greetingLines.js`; what was shown stays on the device).
- **Cook** with scaling by servings or ingredient, °C/°F and metric/US units, protein swaps (meat, vegetarian or vegan, for everyone or any two half and half), ingredient names in the steps colored by type (tap one for its amount), and an optional switch that shows an estimated weight ("~120 g") beside each ingredient.
- **Learn the techniques** (Recipes tab → Techniques): what chop, dice, simmer, sear and other recipe words mean, with drawings and steps, from university and culinary school guides. Those words are also linked in the recipe steps, and open a small panel; a switch above the steps turns that off. Texts are in `src/lib/techniques.js`, drawings in `src/components/TechniqueDrawing.jsx`.
- **Say you cooked it** with an "I cooked this" button: a star rating, a comment and up to 3 photos of the result, shown to anyone who can see the recipe. Cooked counts and average ratings come from these taps and from a check-in after a recipe stayed open while cooking.
- **Edit** your own recipes (name, times, ingredients and steps; step photos move with their steps), or save a private copy of anyone else's.
- **Shop together:** one shopping list per household, merged across recipes and grouped by aisle; pick one or several recipes to see only what they need.
- **Order automatically** (optional): link an Albert Heijn account, preview the week, and send the list to AH.
- **Share** with friends and groups: recommend recipes, comment, and keep a map of food photos from your travels. Pasted into a chat app, a recipe or menu link shows its name and photo (a collage for a menu). A link to a recipe shows its saved swap options too, and you can add the missing ones from the Share panel. **Menus** (Recipes tab → Menus) are named lists of recipes with a course each and a guest count: your household edits them (tap a recipe on a menu to open it; each dish can have its own number of servings), one button adds the whole menu to the shopping list scaled to the guests, and a link shows the menu and each recipe, scaled, to people outside the app. A recipe on a menu can be set to one of its saved protein swaps, and **Cook this menu** (in the app and on the link page) makes one plan: a combined prep list and measure-out list (filter either by dish), an optional timeline back from a serving time, then each recipe's steps with tick boxes. New people join by invitation: the app emails them a login link.
- **Moderate:** anyone can report a recipe, food photo, photo of a cooked result or public comment; reported items are hidden until an admin keeps or removes them, admins are emailed, and an admin can suspend the person who added removed content. Admins work from the Review uploads page (`/admin/review`).

---

## How it fits together

| Platform | Job |
|---|---|
| **GitHub** | Code, pull requests, and the GitHub Actions workflows that deploy everything |
| **Vercel** | Hosts the frontend. Every PR gets a preview URL; merging to `main` updates the live site |
| **Supabase** | Auth (Google sign-in, or an emailed one-time code for invited people), Postgres, file storage and Edge Functions. There are two projects: **production** (real data) and **preview** (PRs and local dev, no real data). Both run in West EU (Ireland) |

**Stack:** React 19, Vite, Tailwind v4, shadcn/ui, React Router v7, Supabase, Gemini (recipe parsing), Resend (admin, invitation and sign-in code emails, sent from `mail.aps75.com`), and Vitest for tests.

**Security in brief:** this is a public repo, so every table has Row Level Security and denies access by default. Sign-up is limited to an email allowlist. The browser only ever sees the Supabase anon key, and secrets never go in the repo.

---

## Project structure

```text
src/
├── components/      # React components; ui/ holds the shadcn/ui base components
├── context/         # AuthContext: session and allowlist check
├── hooks/           # data-fetching and state hooks (useX)
├── lib/             # pure logic (merging, scaling, planning, units…), unit tested
├── pages/           # one file per route: Recipes, Shopping, Ordering, Social, FoodMap, Profile (/people/:id), Settings…
└── tests/           # Vitest tests for src/lib/ and the shared function code

api/                 # Vercel functions for link previews: /r/<token> and /m/<token> pages with their tags, and the preview images

supabase/
├── migrations/      # schema changes, deployed by CI. Never run them by hand
├── functions/       # Edge Functions (parse-recipe, retailer-*, suggest-* (suggest-dishes: dish ideas from the ingredients), pantry-photo, notify-report, send-invite-email, suspend-user, check-cook-photo, backfill-courses, backfill-ingredient-order, backfill-ingredient-weights, backfill-recipe-diet, backfill-original-names, backfill-romanized-names, backfill-dish-history, shared-recipe, shared-menu and invite-from-link (public, no login), …)
│   └── _shared/     # code shared between functions, incl. the retailer adapter and the email, moderation and suspension logic
└── seed.sql         # seed template (no real emails)

docs/
├── architecture.md  # layers, CI/CD, preview drift, security, secrets
├── database.md      # every table, the private schema, relationships
├── adr/             # architecture decision records
└── privacy/         # record of processing, GDPR requests, DPIA

public/              # icons, brand assets, map assets, PWA manifest
spike/               # standalone experiments, not part of the app
.github/workflows/   # deploys, tests, secret scanning (see docs/architecture.md)
```

---

## Documentation

| Read this | For |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | Local setup, environment, branches, PRs, and recovering from common mistakes |
| [docs/architecture.md](docs/architecture.md) | How it's built and deployed, the GitHub Actions workflows, preview drift, the security model, Edge Function secrets |
| [docs/database.md](docs/database.md) | Tables, RLS rules, database functions, the recipe status machine |
| [docs/adr/](docs/adr/) | Why things are the way they are (households, AH tokens, social, food map, editing…) |
| [docs/privacy/](docs/privacy/) | What personal data is processed, where it goes, and how GDPR requests are handled |

---

## Known limitations

- **Shared preview database:** PRs apply migrations to one shared preview project before they merge, so it can drift from production and one PR can block another's migrations. See [Preview drift](docs/architecture.md#preview-drift).
- **Ingredient search is exact, not semantic:** you pick real ingredient names as chips. "Must contain" keeps only recipes with all of them; "What I have" (25 Dec 2026) treats the chips as what is in the kitchen and ranks recipes using any of them by fewest missing ingredients (`src/lib/ingredientRank.js`; your "Always at home" ingredients and salt, pepper, oil and water never count as missing). "Add from a photo" (ADR 0037) reads up to 5 photos of a pantry or fridge with Gemini and adds the food it sees as chips; the photos are not kept. A short sheet then sorts the food by category and asks which protein to cook with, what to use up soon and what the photos missed; recipes show only those using the protein, fewest missing first, then most use-up items. "Get dish ideas" (ADR 0038) asks Gemini for dish names from the chips (optionally steered by a cuisine, a time limit and a diet, chosen with chip rows above the button; the time limit and diet also hide recipes in the list that do not fit, and all three go into the web search links); tapping one searches your recipes, and buttons for the five sources used most in Apicius open a web search for it on that site. Search by meaning (embeddings) is deferred.

## Backlog

- Form validation (React Hook Form + Zod)
- Error tracking (Sentry)
- Analytics (PostHog or Plausible)
- Onboarding empty states
- Lighthouse performance audit
- Avatar storage: consider copying the Google profile photo to Supabase Storage on signup (check free-tier storage first)

---

Logo ("Plate Pin + Check") files are in `public/brand/` and `public/icons/`. The repo moved from `trashmans/hello-fresh-trash-app` to [`apicius-trash/apicius`](https://github.com/apicius-trash/apicius) on 6 Dec 2026, and the Vercel project keeps its old name for now.
