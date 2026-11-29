# 0013. Cookbook photos: add a recipe from photos of cookbook pages

- Status: Accepted (Chris and David, 29 Nov 2026)
- Date: 2026-11-29
- Deciders: Chris, David
- Related: ADR 0009 (link import), ADR 0012 (food photos: shrinking in the browser), `supabase/functions/parse-recipe`

## Context

Recipes come in today as HelloFresh-style PDFs or as links to recipe pages (ADR 0009); Gemini reads either into a recipe. Chris also cooks from printed cookbooks and wants to add those recipes by photographing the pages.

Facts that shape it:

- Gemini reads text from photos as well as from PDFs, so the parsing pipeline can stay the same; only the input changes.
- A recipe in a book often spans two pages, sometimes with a separate photo of the dish.
- Photos taken at home carry the home's GPS location and the phone's details in their metadata.
- Cookbook pages are copyrighted. Recipes in this app are visible to every signed-in user (an invite-only group of friends and family), and uploaded PDFs can be opened by all of them.
- The duplicate check (ingredient fingerprint) works on the parsed recipe, whatever its source.

## Decision

1. **Up to 4 photos per recipe, in order.** Add recipe → **Cookbook photos**: choose photos (library, files or camera), put them in reading order, remove any. One recipe per upload.
2. **Shrunk in the browser, metadata removed.** Each photo is re-encoded as a JPEG, longest side 2000 px (enough to read small print), which drops all EXIF data including GPS — the same approach as food photos (ADR 0012, `src/lib/photoShrink.js`).
3. **Stored with the recipe and visible to everyone, like PDFs.** Photos go in the existing `recipe-pdfs` bucket under `pages/<uploader id>/<recipe id>/<n>.jpg`; signed-in users can view them, only the uploader uploads or deletes. This is Chris and David's choice: the app is invite-only and the photos sit beside the recipe for checking it was read correctly. The page photos are not shown outside the app or to anyone not signed in.
4. **Cover chosen by the uploader.** The uploader picks one photo and drags a box around the dish; that crop becomes the cover (`covers/…`, as for PDFs). Skipping leaves the placeholder.
5. **Read by Gemini, in order.** `parse-recipe` sends the photos to Gemini as images in reading order, with the same recipe prompt as PDFs, plus: read the **cookbook title** and **page number** if they are printed on the pages. Both are stored (`cookbook_title` up to 120 characters, `cookbook_page` up to 10) and shown as "From: *title*, p. *page*"; the uploader can correct them.
6. **One source per recipe.** A recipe has exactly one of: a PDF (`storage_path`), a link (`source_url`) or cookbook photos (`page_photos`, 1–4 paths). Enforced by a database check.
7. **Built in phases**, each its own PR: C1 database, storage rule and `parse-recipe` (tested helpers in `supabase/functions/_shared/cookbook.ts`); C2 the upload screen (choose, reorder, crop, shrink, upload); C3 the recipe view (source line with edit, page photos).

## Consequences

- The privacy page says cookbook photos are sent to Google's Gemini API to read them, like PDFs, and that photos are stored without their file metadata. No new processor; the record of processing's "Recipe catalogue" row adds cookbook page photos.
- Storage: about 300–700 kB per photo after shrinking, so up to ~2.5 MB per recipe. Worth watching against the 1 GB free tier with the food photos (ADR 0012).
- Deleting a recipe deletes its page photos (the app does this as for PDFs and step images).
- Reparse works for cookbook recipes too (it reads the stored photos again).
- Copyright: the deciders accept that page photos are shared within the app. If the app ever opens beyond invited friends and family, revisit point 3 (for example: page photos visible only to the uploader).

## Alternatives considered

- **Photos visible only to the uploader:** less copying of the book; rejected by the deciders to keep cookbook recipes consistent with PDFs, which everyone can open.
- **Delete the photos after reading:** stores the least, but nothing to check against if Gemini misread something, and no reparse.
- **Combine the photos into a PDF in the browser:** would reuse the PDF path unchanged, but needs a PDF library in the app and makes the cover and page view harder.
- **One photo per recipe:** simpler, but many recipes span two pages.
