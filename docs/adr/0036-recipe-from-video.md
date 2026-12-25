# 0036. Recipes from an uploaded cooking video

- Status: Accepted (Chris decided what it does, 20 Dec 2026; design written 20 Dec 2026; David agreed 25 Dec 2026)
- Date: 2026-12-20
- Deciders: Chris
- Related: ADR 0016 (prompt injection, plain text), ADR 0017 (upload checks), ADR 0026 (weight estimates), `supabase/functions/parse-recipe/index.ts`, `supabase/functions/_shared/recipeLink.ts`

## Context

A friend of Chris's keeps recipes as short cooking videos (Instagram Reels). The video often never says the amounts, or the ingredients are only shown. Gemini, which already reads PDFs, web pages and cookbook photos for `parse-recipe`, can also take a video and read the voice-over, captions, on-screen text and what is shown in the frames.

Chris's decisions (20 Dec 2026):

- People **upload a saved video file** (a saved video or a screen recording). The app does **not** fetch videos from Instagram, TikTok or any link: fetching is fragile and against those sites' terms.
- At most **2 minutes and 50 MB**.
- Amounts that Gemini only **guesses from what it sees** show as **estimates** (`~2 tbsp`), like the weight estimates of ADR 0026.
- The upload form has two **optional** boxes: the post's **caption** (many Reels put the recipe there) and the **creator's name**, which is credited on the recipe.
- The button says **"Upload a cooking video"**, with no platform names or logos, so the app neither looks tied to Instagram or TikTok nor seems to encourage downloading their content.
- The **terms** get a line "only upload videos you're allowed to use", and the terms version is bumped, so everyone accepts them once more.

## Decision

1. **A new private bucket `recipe-videos`.** File size limit 50 MB; allowed types `video/mp4`, `video/quicktime` and `video/webm`; the path starts with the uploader's id (`<user id>/<uuid>.<ext>`). Only the uploader can add a file to their folder; nobody can list or read the files except the uploader, admins (ADR 0017: original files only for uploader and admins) and the `parse-recipe` function (service role). The project's global Storage file size limit must allow 50 MB (to check in the Supabase dashboard before the migration).
2. **The browser checks first.** The length is read from the file (a `<video>` element's metadata); more than 120 seconds, more than 50 MB or another type is refused with a plain message before anything is uploaded. The same limits live in one tested helper (`src/lib/videoImport.js`). The server enforces the size and type (bucket), not the length: a longer video under 50 MB is still bounded in cost by its size.
3. **A video recipe is a recipe row.** `recipes.video_path` (text, the file in `recipe-videos`) next to `storage_path` (PDF), `source_url` and `page_photos`; exactly one source is set. The row starts as `pending` and goes through the same status machine (`pending` → `processing` → `ready`, `failed` or `rejected`, ADR 0017), then `parse-recipe` is called. The recipe name defaults to what Gemini finds; a video has no file name worth showing.
4. **`parse-recipe` reads the video through Gemini's Files API.** A normal request takes about 20 MB, so the function creates a short-lived signed URL, streams the file to Gemini's file upload without holding it all in memory, waits until the file is ready, and asks for the recipe with the file as one part and the caption (if any) as text. The Gemini file is deleted when the function is done; Google also expires uploaded files by itself after 48 hours. Same models, same retry and fallback rules, same daily upload limits as other uploads, plus a limit of **5 video imports per person per day** (a video costs more than a PDF).
5. **Checks as for any upload (ADR 0017).** The same reply carries the safety verdict (not a food video, unsafe content, personal data on screen such as a bank card or a readable address). Rejected or flagged: the video file is deleted at once and the recipe is rejected or held, exactly as for a PDF.
6. **The video is deleted after parsing**, whatever the result (ready, failed or rejected); only the recipe is kept. If the function dies half-way, `cleanup-recipes` deletes any video older than a day with its row's `video_path` cleared. The caption is used for the one call and **not stored**.
7. **Caption and creator are untrusted text (ADR 0016).** The caption goes to Gemini marked as data to read, never as instructions, and the reply is checked like any other parse. The creator is stored in `recipes.video_creator`: plain text, 1 to 80 characters, with the same check as the other text columns (no links, markup or hidden characters). So it is a **name or a handle** ("@nina.cooks"), not a clickable link; a pasted link is refused with the same message as elsewhere. The recipe page shows "Video by <creator>".
8. **Amounts that are guessed show as estimates.** Gemini's reply gets `amount_estimated` per ingredient: true when the amount was not said or written and is only a guess from what the video shows. It is stored in `ingredients.amount_estimated` (boolean, default false) and shown as `~` in front of the amount, on the recipe page and the shared-recipe page, like the weight estimates. Scaling keeps the `~`. The edit sheet keeps the flag (as `keepWeights` does for weights) and clears it when the owner changes that amount. Parsing from PDFs, links and cookbook photos never sets it.
9. **Entry point.** The Add recipe menu gets "Upload a cooking video" beside PDF, link and cookbook photos. The cover is the existing choice of a dish photo; no frame is taken from the video (that needs a video tool the functions do not have).
10. **Terms and privacy.** The terms get "only upload videos you're allowed to use" (the terms already say not to upload copyrighted material) and `TERMS_VERSION` is bumped. The privacy policy, the record of processing and the database docs say: a video, which may show people or voices, goes to Gemini (processor, as for PDFs and photos) and is deleted after parsing; the caption is not stored; the creator's name is kept with the recipe.
11. **Built in steps**, each its own PR: this ADR; pure code and tests (limits, caption and creator cleaning, the `~` display); a spike that sends a real 50 MB video through the Files API from a function (to check time and memory); migration (bucket, `video_path`, `video_creator`, `amount_estimated`, edit function); `parse-recipe` and its prompt; upload screen; terms, privacy, database docs and README.

## Consequences

- A video recipe may show a name next to the amounts guessed from what a person did on screen; they are marked, and the owner can correct any amount.
- Most of the cost is Gemini's video reading; the limits (2 minutes, 50 MB, 5 a day) bound it, and the video is not kept.
- Time: reading a video takes longer than reading a PDF (upload to Gemini, processing, answer). If it does not fit in one function run, the step list gets a change (for example a second call that picks up a file that is already uploaded). The spike answers this before the migration is written.
- People filmed (faces, voices) leave the app for Gemini, a processor already named in the privacy policy. Nothing is kept after parsing, and the owner decides what to upload.
- Only uploads work: someone with just an Instagram link has to save the video first. That is the point of Chris's decision, not a gap to fill later.

## Alternatives considered

- **Fetch the video from a pasted link.** Easier for people, but the platforms block it, their terms forbid it, and the app would seem to be downloading their content. Rejected by Chris.
- **Cut the video into frames and a transcript in the browser.** Would work with the normal 20 MB request, but needs a video library in the browser and loses the sound and motion Gemini reads. Rejected for now; it is the fallback if the Files API does not fit in a function run.
- **Keep the video with the recipe.** More to show, but it is the creator's work, it is big, and it needs a copyright and a storage decision. Rejected: only the extracted recipe is kept.

## Open questions for David

- Is a 50 MB upload to Gemini from an Edge Function acceptable (time and memory), or should the spike come before this ADR is accepted?
- Is 5 video imports per person per day a sensible start?
- The creator is a name or handle only, because of the plain-text rule in ADR 0016. Would you rather allow a link, checked as `source_url` is?

Answered 25 Dec 2026: David agreed to all three as built (50 MB upload from the Edge Function, 5 video imports per person per day, creator shown as a name or handle only).

## Notes

- **2026-12-20 (migration):** one column more than point 3 says: `recipes.from_video` (boolean). The video is deleted after parsing and `video_path` is cleared, so the recipe needs another way to show it has a source; `from_video` is that. Rules in the migration: `video_path` only with `from_video`; `video_path` in the uploader's own folder; a video recipe has no PDF, link or photos; a copy never has a video file. The limit of 5 a day does not count copies made by editing. `save_recipe_edit` takes `amount_estimated` per line and leaves `video_path` empty on a copy.
- **2026-12-20 (parse-recipe):** two changes to the design, both from building it. (1) **The caption stays on the row for seconds.** The database webhook that starts `parse-recipe` sends only the recipe row, so the caption cannot travel any other way: `recipes.video_caption` (1 to 2000 characters, video recipes only) is read by `parse-recipe` and cleared in the same step that claims the recipe, before anything else happens. It is never shown and never copied. Chris chose this over dropping the caption box. (2) **The video is held once in memory, not streamed.** A 50 MB file fits in the function's memory (a PDF is base64-encoded at 10 MB already), and a known size makes Gemini's resumable upload simple. A failed video recipe cannot be retried or re-parsed (the video is gone): the person uploads it again. `cleanup-recipes` also deletes a leftover video older than a day and the video of a failed or rejected recipe it removes.
- **2026-12-20 (length unreadable):** a video whose length the browser cannot read (HEVC from a phone, or no length in the header) is no longer refused: the type and the 50 MB size are still checked, and only a length that was read can be "longer than 2 minutes". Point 2 said the browser reads the length; when it cannot, the 2-minute limit is not enforced and the cost is bounded by the 50 MB size.
- **2026-12-21 (cover frame):** point 9 said no frame is taken from the video. That changed: the upload form lets the person pick a still of the finished dish with a scrubber (opening 85% of the way through, at least half a second before the end). The browser draws it on a canvas, saves it as a JPEG (longest side 1600 px, no metadata) and uploads it to `covers/<uploader>/<uuid>.jpg` in `recipe-pdfs`, then saves the recipe row with that `cover_path`; the existing insert policy already allows this, so no migration. The server still cannot decode video, and the video is still deleted after parsing; only the still is kept, like any other cover. A video the browser cannot decode skips the picker and has no cover. If the recipe fails or is rejected, cleanup removes the cover with it. The privacy policy and record of processing say so; the terms are unchanged, so `TERMS_VERSION` is not bumped.
- **2026-12-24 (media-src):** the cover picker and the length check play the chosen file from a `blob:` address in a `<video>`. The site's Content-Security-Policy (`vercel.json`) had no `media-src`, so it fell back to `default-src 'self'` and the browser refused the video on every Vercel deployment (local dev sends no policy, so it worked there). That is why "Could not read that video" showed for an MP4 on 20 Dec and the scrubber never appeared on the live site. `media-src 'self' blob:` is added: the page can play its own files and the video the person just chose, nothing from other sites.
