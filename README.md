# Apicius

*Less planning. More tasting.*

Apicius is a web app for collecting your recipes, planning the week and building the shopping list. It started with HelloFresh recipe cards. It's named after the oldest surviving Roman cookbook and was formerly called Hello Fresh Trash.

**Live app:** <https://apicius-trash.vercel.app/> (installable on your phone's home screen)

---

## What it does

- **Add recipes** from a HelloFresh PDF, a link to a recipe page, or photos of a cookbook page. Gemini reads each one into a name, ingredients, steps and nutrition, in English.
- **Find recipes** by ingredient, equipment, or whose they are (all, mine, friends').
- **Cook** with scaling by servings or ingredient, °C/°F and metric/US units, and protein swaps (vegetarian, meat, or half and half).
- **Edit** your own recipes, or save a private copy of anyone else's.
- **Shop together:** one shopping list per household, merged across recipes and grouped by aisle.
- **Order automatically** (optional): link an Albert Heijn account, preview the week, and send the list to AH.
- **Share** with friends and groups: recommend recipes, comment, and keep a map of food photos from your travels.

---

## How it fits together

| Platform | Job |
|---|---|
| **GitHub** | Code, pull requests, and the GitHub Actions workflows that deploy everything |
| **Vercel** | Hosts the frontend. Every PR gets a preview URL; merging to `main` updates the live site |
| **Supabase** | Auth (Google sign-in), Postgres, file storage and Edge Functions. There are two projects: **production** (real data) and **preview** (PRs and local dev, no real data). Both run in West EU (Ireland) |

**Stack:** React 19, Vite, Tailwind v4, shadcn/ui, React Router v7, Supabase, Gemini (recipe parsing), and Vitest for tests.

`cleanup-migrations-preview.yml` handles the common case. When a PR that added migration files is closed without merging, it marks those versions as reverted on preview (`supabase migration repair --status reverted`), which removes the blocking history rows.

**What it does not do:**

- **Undo schema changes.** Columns, tables and policies the abandoned migration created stay in preview as unused leftovers. They don't block anything. A later migration that creates something with the **same name** will fail on preview until the leftover is dropped by hand.
- **Catch renamed or deleted migrations inside an open PR.** It only sees the PR's final files. If a migration was pushed to preview and then renamed or removed before the PR closed, the old version stays on preview. **Rule: once a migration has run on preview, never rename or edit it — add a new migration instead.**
- **Let two PRs with migrations coexist.** While one open PR's migration is on preview, other PRs' `db push` is blocked until it merges or closes.
- **Clean up edge functions.** PRs also deploy their edge functions to preview, and nothing redeploys `main`'s version when a PR is abandoned.

For manual recovery, see [CONTRIBUTING.md → Recovery: preview migrations blocked](CONTRIBUTING.md#recovery-preview-migrations-blocked).

The standard fix for all of this is a throwaway database per PR (Supabase Branching, Pro plan). This workaround is fine while there's roughly one migration PR open at a time.

---

### Backend & Data Layer

| Technology | Role |
|---|---|
| **Supabase Auth** | User authentication. Google OAuth with email allowlist enforced at the database level. Sessions managed by the Supabase JS client and stored in localStorage. |
| **Supabase Database** | Postgres database hosted by Supabase. Stores recipes, ingredients, and shopping lists. Schema defined in `supabase/migrations/` and deployed automatically by CI. Row Level Security enabled on all tables. |
| **Supabase Storage** | File storage for uploaded recipe PDFs and, in the private `food-photos` bucket (JPEG only, 2 MB a file), food map photos: uploaded and deleted only in the owner's folder, read by whoever may read the photo's row. |
| **Supabase Edge Functions** | Serverless functions running on Deno. Three functions handle the parsing pipeline: `parse-recipe` sends uploaded PDFs to Gemini and writes results to the database; `retry-parse` resets failed recipes for re-processing; `cleanup-recipes` runs hourly to remove stale records. |
| **Gemini 3.5 Flash-Lite** | Google AI model used inside `parse-recipe` (switched from Gemini 2.5 Flash, which Google no longer serves to newly created API projects) to extract recipe name, ingredients, steps, and metadata from uploaded PDFs. The PDF is sent as a base64-encoded inline attachment. Handles dual-quantity HelloFresh ingredient formats (e.g. "4 oz \| 8 oz") by always extracting the first/base quantity and setting `servings` from the corresponding column header. The source PDF can be in any language — Gemini translates every extracted field into English as part of parsing (except `source_name`, kept as written), so recipe name, ingredients, and steps always end up stored and displayed in English regardless of the original language. Count-only kit items get a shoppable unit ("Cannellini Beans 1" → 1 can; stock concentrate → stock cube; sauces → jar), and steps are rewritten concisely in the model's own words, prioritising cut size, heat level, cooking time and what "done" looks like, without merging or splitting steps (step photos are matched by position). Changes to these rules only apply to recipes parsed afterwards; use admin re-parse for existing ones. Gemini's reply is treated as untrusted input ([ADR 0016](docs/adr/0016-prompt-injection.md)): a system instruction tells it to ignore instructions inside the document, and only the reply cleaned by `_shared/recipeOutput.ts` is stored. |
**Security in brief:** this is a public repo, so every table has Row Level Security and denies access by default. Sign-up is limited to an email allowlist. The browser only ever sees the Supabase anon key, and secrets never go in the repo.

---

## Project structure

```text
src/
├── components/      # React components; ui/ holds the shadcn/ui base components
├── context/         # AuthContext: session and allowlist check
├── hooks/           # data-fetching and state hooks (useX)
├── lib/             # pure logic (merging, scaling, planning, units…), unit tested
├── pages/           # one file per route: Recipes, Shopping, Ordering, Social, FoodMap, Settings…
└── tests/           # Vitest tests for src/lib/ and the shared function code

supabase/
├── migrations/              # database schema changes (SQL) — deployed automatically via deploy-migrations-preview/prod CI; never run manually after bootstrap
├── seed.sql                 # template for seeding initial data (no real emails — swap in locally)
└── functions/
    ├── parse-recipe/        # claims pending recipe, sends the PDF — or for a link recipe the page's schema.org Recipe or text, fetched with safeFetch (else the link via url_context), and the page photo stored as the cover, plus its step photos (HelloFresh.com page data or HowToStep images, only when Gemini keeps the same steps) or up to 6 photos from the post as page_images — or for a cookbook recipe its 1–4 page photos as images in order, also reading the book title and page (kept if the uploader set them; _shared/cookbook.ts) — to Gemini 3.5 Flash-Lite, extracts structured data (handles dual-quantity HelloFresh format), tags oven temperatures inline as {{temp:VALUEU}} for unit conversion at render time, classifies protein_source into a fixed category set, gets per-serving nutrition from Gemini as two separate sets (values printed on the card, and its own estimate from the ingredients), keeps the printed value where there is one, and records every field that fell back to the estimate in nutrition_estimated (decided in code, not by Gemini; values are coerced to numbers and rounded before saving), writes ingredients + status=ready; Gemini call runs with minimal thinking, up to 75 s per attempt; when Gemini reports it is overloaded (500 / 503) it retries up to 3 more times, alternating between 3.5 Flash-Lite and 3.8 Flash with 1 s / 5 s / 15 s waits, after a timeout or 429 it retries once on the same model, and if Gemini withholds a reply for RECITATION (output too close to published text) it retries once on the other model; steps are written in Gemini's own words (same quantities, times, temperatures and order) to avoid that filter — all within a 120 s budget that keeps the function under its wall-clock limit
    ├── retry-parse/         # resets a failed recipe to pending (max 3 retries)
    ├── admin-reparse/       # admin-only; clears a ready or failed recipe (any uploader) and sets it back to pending so parse-recipe runs again; refuses edited copies (ADR 0015) — the app warns before reparsing an edited recipe, and parse-recipe clears edited_at / edited_by
    ├── admin-set-cover/     # admin-only; sets cover_path on an existing recipe (recipes has no client UPDATE policy — see security rules)
    ├── retailer-products/   # searches the household's AH through its link (POST { query }; English works: Gemini turns it into AH's Dutch words first, see _shared/translateSearch.ts, and both are searched), caches the products in retailer_products (with their photo), returns the orderable ones with imageUrl; needs ah_enabled and a linked account; fake AH on preview
    ├── retailer-week/       # this week's AH snapshot for the preview, read-only (POST {}): the household's current AH list plus this week's product info for the staples that need a live answer (search-term staples; pinned staples that can stock up on bonus); staples are read on the server, never taken from the request; caches every product seen; needs ah_enabled and a linked account; fake AH on preview. The browser plans with it (src/lib/weekPreview.js)
    ├── retailer-send/       # (1 Dec: a send that reaches AH also saves this week's recipes) sends this week's preview to the household's AH list (POST { weekStart, lines, stapleUpdates }): checks the request (sendPlan.ts), allows only the owner of a household with ah_enabled and send_enabled, one send at a time, re-reads the AH list and writes only what adds something (never removes or lowers), saves staple dates for lines on the list afterwards, records the run in household_weekly_runs / household_run_lines; fake AH on preview
    ├── link-account/        # signed-in user links / unlinks / checks their household's AH account (POST { action: 'status' | 'link' | 'unlink', pasted }); linking needs households.ah_enabled; never returns tokens
    ├── place-search/        # food map place search (ADR 0012, F1c; POST { mode: 'reverse', lat, lon } or { mode: 'search', q }): Geoapify through our server (key in the GEOAPIFY_API_KEY secret; Nominatim until 28 Nov, which blocked Supabase's servers) — the location is coarsened to 1 decimal, one call a second for the whole app (take_nominatim_slot), cities cached 30 days, searches not stored, 300 lookups per person an hour; logs no locations, search text or the key
    ├── find-recipes/        # recipes for a food photo's dish (ADR 0012, F4; POST { photoId }): owner only; Gemini with Google Search grounding (dish name, cuisine, country only) → up to 3 pages + Google's Search Suggestions, nothing stored, links never fetched by the app; 50 searches per person a day; logs no dishes
    ├── suggest-dish/        # dish suggestions for a food photo (ADR 0012, F3; POST { photoId, again? }): owner only; the 400 px thumbnail goes to Gemini without search grounding (DISH_PROMPT), up to 3 suggestions saved for the owner only; 400 requests per person a day; logs no photos or dish names
    ├── estimate-nutrition/  # nutrition after a recipe edit (ADR 0015 step d; POST { recipeId }): only the person who just edited their own recipe or copy, within 15 minutes, 30 a day (take_nutrition_estimate(), migration 20261206000005); Gemini gets name, servings and ingredients; every value saved as estimated
    ├── suggest-swaps/       # protein swap options (POST { recipeId, direction, more? }): saved batch, or Gemini (3.8 Flash, then Flash-Lite) for 3–4 new options checked by _shared/swapOptions.ts; limits 20 batches per recipe/direction, 40 options per user per day
    ├── cleanup-recipes/     # hourly cron; deletes failed recipes after 48 h (with their PDF, cover, page images and cookbook photos), resets stuck processing
    └── _shared/             # code shared by functions (not deployed as a function itself)
        ├── retailer/        # retailer adapter (ADR 0004): one interface (getAccessToken, searchProducts, getPromotions, readList, writeListLines) for every retailer
        │   ├── productSearch.ts # searchRetailerProducts: query check (2–60 chars), household + ah_enabled check, search through withAccessToken, product-cache rows, orderable results only
        │   ├── weekSnapshot.ts  # getWeekSnapshot: household + ah_enabled check, then with one token refresh reads the list and looks up staples (stapleLookup: by search term, or by product title matched by id for bonus; pinned staples whose cached product has no photo get one photo-only lookup, run after the plan's lookups, that only fills the product cache), at most MAX_LOOKUPS searches, identical queries once; product-cache rows; a retailer failure fails the whole snapshot
        │   ├── sendPlan.ts    # Send to AH (phase 6) server checks: checkSendRequest (Monday week, 1–60 lines, quantity 1–20, valid ids and descriptions, no duplicates, staple updates limited to the planner's date fields and tied to a line), planWrites (against the AH list as it is now: add / increase / untick only, never lower or remove, re-send writes nothing), applicableStapleUpdates (dates only for staples whose line is on the list afterwards)
        │   ├── sendWeek.ts    # sendWeek: one send in order — request check, who may send (owner, both switches), start run (busy if one is running), read list + planWrites + write with one AH login, staple dates for lines on the list, close the run with each line's outcome (error codes only); an AH failure closes the run as failed
        │   ├── accountLinking.ts # linkAccount / unlinkAccount / getLinkStatus: checks everything before using AH's one-time login code, seals the refresh token with a new data key, replaces any old link, audits
        │   ├── pgStores.ts    # Postgres TokenStore + LinkStore over SUPABASE_DB_URL (postgres.js); the only code that touches private.retailer_accounts
        │   ├── accountTokens.ts # withAccessToken(): single-flight refresh (ADR 0003/0007) — lock the row, refresh, re-encrypt the rotated token, audit and commit before the access token is used; AH refusing the token marks the account relink_needed
        │   ├── types.ts       # retailer-neutral types + RetailerError codes (disabled, auth, http, timeout, schema, invalid, unsupported, not_linked)
        │   ├── ahSchema.ts    # checks AH responses and maps them to our types (schema error instead of wrong data); picks each product's 200 px photo, accepting only https URLs on static.ah.nl; builds list PATCH items, refusing quantity < 1 (never removes)
        │   ├── ahAdapter.ts   # real AH mobile API: timeouts, retry with backoff on 429/5xx, spaced requests, one PATCH per line, kill switch
        │   ├── fakeAdapter.ts # made-up products and an in-memory list for preview/local — never touches AH
        │   └── index.ts       # retailerAdapterFor(): real AH on production, or on preview with RETAILER_AH_MODE=real (test window, test account only); fake otherwise. With the real adapter, RETAILER_AH_ENABLED=true is the kill switch
        ├── cookbook.ts      # cookbook photos (ADR 0013), pure, used by parse-recipe and the app: MAX_COOKBOOK_PHOTOS (4), cookbookPhotoPaths(), cookbookPromptPrefix(), cleanCookbookSource(), isJpeg(), cookbookSourceLabel()
        ├── dishes.ts        # food map dishes (ADR 0012, F3), pure: DISH_PROMPT, checkDishSuggestions() (≤3, by confidence, no repeats, not_food → none), checkDishChoice(), tasteAtlasLink(), dishPrompt(place) (the photo's place name as a hint, 1 Dec)
        ├── recipeSearch.ts  # food map recipes (ADR 0012, F4), pure: recipeSearchPrompt(), recipePagesFrom() (≤3 https pages in Google's order), searchSuggestionsHtml()
        ├── places.ts        # food map place search (ADR 0012), pure: checkPlaceRequest (coarsens to 1 decimal), reverseUrl / searchUrl for Geoapify (key passed in), cacheKey, placeFromReverse (city, country), placesFromSearch (≤5 short labels, city or exact spot); ATTRIBUTION
        ├── recipeOutput.ts  # prompt injection (ADR 0016), pure, used by parse-recipe, the other Gemini checks and the app: cleanParsedRecipe() (Gemini's reply → known fields only, limits, no links, markup or hidden characters), cleanText(), tidyTyped() (typed or pasted text: invisible characters dropped silently), isPlainText() (typed links or markup get a message; the same pattern is a check constraint on those columns, migration 20261206000006), escapeLike() (names in ilike lookups), sameSiteImage() (a cover address from Gemini only on the recipe's own site)
        ├── recipeLink.ts    # link recipes (ADR 0009), pure: checkRecipeUrl, isPrivateAddress, parseIsoDuration, extractRecipeData (schema.org Recipe JSON-LD), pageText, pageImage, recipeSourceText, linkFilename; helloFreshStepImages(), pagePhotos(), step images in extractRecipeData()
        ├── swapOptions.ts   # protein swaps (ADR 0010), pure: swapPrompt() and checkSwapOptions() (valid kinds, replaced names matched to the recipe, at most 4 options)
        ├── editNutrition.ts # recipe editing (ADR 0015 step d), pure: nutritionPrompt() and checkNutrition() (rounding, per-serving upper limits, all values estimated)
        ├── safeFetch.ts     # fetches a pasted link or its photo without SSRF: checkRecipeUrl, every resolved address public (Deno.resolveDns or DNS-over-HTTPS), ≤3 redirects re-checked, content type and size limits, timeout
        └── tokenCrypto.ts   # envelope encryption for retailer refresh tokens (ADR 0003): sealNewToken / openToken / resealToken / rewrapDataKey, AES-256-GCM with the account id bound in; master keys from RETAILER_TOKEN_KEY_V<n>
├── migrations/      # schema changes, deployed by CI. Never run them by hand
├── functions/       # Edge Functions (parse-recipe, retailer-*, suggest-*, …)
│   └── _shared/     # code shared between functions, incl. the retailer adapter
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
- **Ingredient search is exact, not semantic:** you pick real ingredient names as chips, and recipes must contain all of them. Search by meaning (embeddings) is deferred.

## Backlog

- Form validation (React Hook Form + Zod)
- Error tracking (Sentry)
- Analytics (PostHog or Plausible)
- Onboarding empty states
- Lighthouse performance audit
- Avatar storage: consider copying the Google profile photo to Supabase Storage on signup (check free-tier storage first)

---

Logo ("Plate Pin + Check") files are in `public/brand/` and `public/icons/`. The repo moved from `trashmans/hello-fresh-trash-app` to [`apicius-trash/apicius`](https://github.com/apicius-trash/apicius) on 6 Dec 2026, and the Vercel project keeps its old name for now.
