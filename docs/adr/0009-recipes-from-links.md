# 0009. Recipes can be imported from a web link

- Status: Accepted
- Date: 2026-11-22
- Deciders: Chris (David reviews the PR)

## Context

Recipes could only be added as PDFs. Many recipes people want to cook are on websites. Most recipe sites publish the recipe as schema.org `Recipe` data (JSON-LD) for search engines; some only build the page in the browser, and some put recipes behind a paywall. Fetching a URL that a user supplies from our server is a classic way to reach internal services (SSRF).

## Decision

1. **Same pipeline as PDFs.** The app inserts a `recipes` row with `source_url` and no `storage_path`; the existing webhook runs `parse-recipe`, which fetches the page instead of downloading a PDF. The Gemini prompt, duplicate checks, statuses, Retry and admin re-parse are shared. A link already in the catalogue is rejected as a duplicate.
2. **Recipe data first, then page text, then Gemini's url_context.** `parse-recipe` reads the page's schema.org Recipe (`_shared/recipeLink.ts`) and writes it out like a recipe card for Gemini. Without Recipe data it sends the page's readable text; when that is almost empty (pages built in the browser) Gemini reads the link itself with its url_context tool. Paywalled recipes fail like an unreadable PDF.
3. **Safe fetching** (`_shared/safeFetch.ts`): https only, no IP addresses, local names, logins or odd ports; every address the host resolves to must be public, checked again on each of at most 3 redirects; only HTML (3 MB) or JPEG/PNG/WebP (5 MB); 10 s per fetch.
4. **The cover photo is stored.** The page's main photo (Recipe image, else `og:image`) is downloaded once and stored like a PDF cover, so it always loads and no viewer's browser contacts the recipe site. It is kept for this private, invite-only app; the recipe page links to the original.
5. **Steps are written in Gemini's own words**, as for PDFs; the original page is linked, not copied.
6. **Step photos and "Photos from the page"** (added 25 Nov 2026). When each step has its own photo — HelloFresh.com pages (in the page's Next.js data) or schema.org `HowToStep.image` — Gemini is asked to keep the same number of steps, and the photos are stored as `recipe_step_images` only if it did (link recipes may have steps without a photo). Otherwise up to 6 photos from the post itself (`pagePhotos()`: no logos, author photos, icons, thumbnails or the cover) are stored in `recipes.page_images` and shown under the steps, not tied to steps. Both are fetched with `safeFetch` (2 MB each, 25 s in all) and stored like the cover; a reparse replaces them. Pages Gemini reads itself (url_context) get none.

## Consequences

- One code path for both kinds of recipe; PDF behaviour is unchanged.
- Our server contacts the recipe site (its IP, not the user's), and the page text goes to Gemini. The privacy policy and record of processing say so.
- Remaining SSRF risk: the runtime resolves the host again when connecting (DNS rebinding). Acceptable because Supabase Edge Functions don't reach our database or other private services by address; the checks stop ordinary attempts.
- Sites that block automated requests will fail; the person can still save the page as PDF and upload it.

## Alternatives considered

- **A separate import function with a refactored prompt module.** Rejected: more code and two pipelines to keep in step.
- **Showing the photo from the recipe site** (no copy). Rejected: breaks when the site changes and makes every viewer's browser contact the site.
- **Recipe data only, no Gemini fallback.** Rejected: too many sites would fail.
- **2026-12-04 (bug fix, point 6).** "Photos from the page" also took site chrome on some sites (supichka.com: a Facebook share button, App Store badges, a magnifier, an ad, other recipes' thumbnails). `pagePhotos()` now skips share/social buttons, app badges, banners, ads, arrows and print/magnifier images by name, alt or class, and reads sizes written into file names with underscores (`fit_92_80.jpg`). Existing recipes keep their photos until an admin Reparse.
- **2026-12-18 (bug fix).** When our own fetch was refused (403 from a paywalled site such as NYT Cooking), Gemini was asked to read the link itself, could not open the page either, and wrote a plausible recipe from the title alone: invented steps, saved as if real. Now (`_shared/linkRead.ts`) the prompt tells Gemini not to invent a recipe it cannot read, and the import fails with `link_unreadable` unless Gemini's reply (`urlContextMetadata`) shows the page was actually retrieved, or when Gemini answers `unreadable`. The failed card tells the person to upload the recipe as a PDF. Recipes already saved this way must be deleted by hand.
