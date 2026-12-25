# 0032. Name and photo in the preview of a share link (recipes and menus)

- Status: Accepted (Chris decided 17 Dec 2026; David agreed 25 Dec 2026)
- Date: 2026-12-17
- Deciders: Chris
- Related: ADR 0020 (share links), ADR 0029 (swap options on links), ADR 0031 (menus; menu links, added 17 Dec), `vercel.json`, `supabase/functions/shared-recipe/index.ts`, `supabase/functions/_shared/sharedRecipe.ts`

## Context

When a share link (`/r/<token>`) is pasted into WhatsApp, iMessage or Slack, the chat app shows a preview card. Today the card shows the app icon and "Apicius: your recipe catalogue. Less planning. More tasting.", the same for every link. Chris wants the recipe's name and food photo there (17 Dec).

The preview is built by the chat app (on the sender's phone or on its own servers) by fetching the page once and reading its `<meta property="og:…">` tags. That fetch does not run JavaScript. Apicius is a single-page app: `vercel.json` sends every address to the same `index.html` with one fixed set of tags, and the recipe only loads after the page's JavaScript runs. So no chat app can see the recipe.

Three limits shape the fix:

- The recipe may only be read through `shared-recipe` (ADR 0020), which needs no login and rate limits per address. The service role key must never reach Vercel (CLAUDE.md), so a Vercel function can only use that public function.
- The cover in the public view is a one-hour signed link, which expires after a preview is cached.
- WhatsApp shows a preview image only if it is small (about 300 KB or less; link imports and cookbook covers are often larger).
- Supabase Edge Functions cannot return a web page to a browser (HTML is served as plain text), so the page itself has to come from Vercel.

## Decision

1. **The preview shows the recipe's name and its cover photo** (Chris, 17 Dec), plus a short line (servings and time, or "A recipe shared on Apicius"). Never the sharer's name (the page's join box shows a first name since 25 Dec 2026, ADR 0020; previews still never do), the PDF, other photos or comments. A link that is wrong, ended or stopped, and a recipe without a cover, get the normal Apicius card (the icon), so a preview never confirms whether a token exists.
2. **A Vercel function serves `/r/<token>`.** `vercel.json` sends that path to the function, which fetches the public view from `shared-recipe`, takes the app's built `index.html` and fills in `og:title`, `og:description`, `og:image`, `og:url`, `og:site_name` and `twitter:card` for this recipe. The page then loads and works exactly as before, for people and for crawlers. Any failure falls back to the plain `index.html`. The function tells `shared-recipe` `purpose: 'preview'`, which counts against its own limit (600 a minute per calling address, instead of 60 for a visitor), because Supabase sees every preview request as coming from Vercel; past the limit a preview is simply the plain card. Anyone who sends that purpose by hand only gets a higher limit on reading a link they already have.
3. **The image has its own stable address**, `/r/<token>/image`, a second Vercel function. It asks `shared-recipe` for the cover, fetches it (only from our own storage), shrinks it to a 1200 × 630 JPEG under 300 KB (`sharp`) and sends it. The signed link therefore never appears in a page and cannot expire under a cached preview. Same token, same rules: it works only while the link works, and it is not cached by us, so a stopped link stops serving it.
4. **All text is escaped** and cut to length by tested pure code in `src/lib/linkPreview.js`; a recipe name can never break out of a tag. The function itself only reads, builds and sends.
5. **No secrets and no database access** in Vercel: it reads `VITE_SUPABASE_URL` (a public value) and calls the public function. No new Supabase function, table or migration.
6. **Headers stay:** `/r/*` keeps `no-store`, `noindex` and `no-referrer`; the image response gets the same `noindex`. The deploy workflows (frontend preview and production) must also run when `api/**` changes.
7. **Privacy:** chat apps fetch the page and image when a link is shared; some do it on their own servers (Slack, Facebook), WhatsApp and iMessage mostly on the sender's device. What they see is what anyone with the link sees. The privacy page and the record of processing get one sentence each; the terms version does not change.
8. **Built in steps**, each its own PR: (a) this ADR; (b) tested pure code (escaping, tag text, filling the page); (c) the two Vercel functions, the rewrite and the workflow paths; (d) privacy page, record of processing, README and docs.
9. **Menu links get the same** (Chris, 17 Dec: "the menu name and some images of the courses"). `/m/<token>` (the menu page only; recipe pages at `/m/<token>/<n>` keep the plain card) is served by `api/m.js`, and `/m/<token>/image` by `api/m-image.js`. The title is the menu's name; the description is "N recipes · serves N" (the note is free text, so it is not used). The image is **one collage of up to 4 dish photos**: the first photo of each course in meal order, then the rest in menu order, laid out as 1 full, 2 side by side, 3 (one large, two small) or 4 in a grid, 1200 × 630, JPEG, under 300 KB. A menu with no photos at all, a wrong, ended or stopped token, get the plain card. The functions call `shared-menu` with `purpose: 'preview'` (the same separate limit of 600 a minute), take the cover links from the menu answer, fetch them only from our own storage, and never cache. The collage layout and tags are tested pure code (`src/lib/menuPreview.js`), reusing the escaping of `src/lib/linkPreview.js`; `/m/*` already has `no-store`, `noindex` and `no-referrer` headers. No new table, migration or secret. Built in the same steps: (a) this section; (b) tested pure code; (c) `shared-menu` preview purpose, the two functions, rewrites; (d) privacy page, record of processing, README for both kinds of preview.

## Consequences

- Opening a link page now calls `shared-recipe` twice: once from the function for the tags (the preview limit) and once from the browser (the visitor's 60 a minute).
- A preview is cached by the chat app, often for days. After a recipe is renamed or its cover changed, an already-sent preview stays as it was; a new share shows the new one.
- Link previews of ended links show the plain card at once, but a chat app that cached an earlier preview keeps showing it. Revoking a link cannot recall it.
- The repo gets its first Vercel functions and one new dependency (`sharp`). Chris runs `npm install sharp` when step (c) starts.
- Previews cannot be tried from `localhost`; check them on the preview deployment (a preview URL pasted into WhatsApp, or a link preview checker).

## Alternatives considered

- **Server-side rendering the whole app:** far more than this needs.
- **Only serve the tags to crawlers (by user agent):** more code and fragile (chat apps change their names); the same page for everyone is simpler and the function falls back safely.
- **Supabase image transformations for the resize:** depends on a paid plan; `sharp` does not.
- **Point `og:image` straight at the signed cover link:** expires after an hour and is not shrunk.
- **A generic card with only the photo (no name):** Chris chose name and photo; the name is already visible to anyone with the link.
