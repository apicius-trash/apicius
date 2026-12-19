# Data protection impact assessment: Food map

- Feature: docs/adr/0012-food-map.md
- Prepared: 2026-11-26 (Chris, drafted with Claude)
- Signed off: Chris and David, 2026-11-26 (with the 26 Nov changes to ADR 0012 points 6 and 7)
- Not legal advice. Done in the spirit of GDPR Article 35 because the feature processes location data on a large scale relative to this app, and location can reveal sensitive patterns.

## 1. What the processing is

Friends upload food photos. The app reads where each photo was taken, shows the photos on a map to the people the owner chooses, recognises the dish with Gemini, and suggests recipes.

| Data | From | Stored? | Who sees it |
|---|---|---|---|
| Photo (shrunk, metadata removed) and thumbnail | Owner's upload | Yes, private bucket | Owner + chosen audience |
| Location: nearest city (default) or exact spot (if chosen) | Photo EXIF, or the owner's pin | Yes | Owner + chosen audience |
| Exact GPS from the file when city-level is chosen | Photo EXIF | **No** (read in the browser only) | Nobody |
| Date taken | Photo EXIF | Yes (date only, no time) | Owner + chosen audience |
| Who opened a photo (since 9 Dec 2026) and how many | Viewer's browser (opening a photo in the map or on a recipe page) | Yes: viewer, photo and time; the number is kept on the photo. The owner's own opens are not recorded | The number: owner + chosen audience. Who viewed: **nobody** (no one can read it; deleted with the photo or the viewer's account) |
| Dishes (up to 6 plates per photo, ADR 0034): for each plate Gemini's most likely suggestion as an "AI estimate" (since 1 Dec 2026), or the uploader's choice from the top 3 (or their own name), cuisine, country | Gemini (image recognition with the place name as a hint, no search grounding) + uploader's choice | Yes (the dish; the 3 suggestions are kept, owner-only, until the uploader keeps or replaces the estimate) | Owner + chosen audience |
| Comments on the photo (since 19 Dec 2026, ADR 0035): text (up to 500 characters), author, time, time edited | Anyone who can see the photo | Yes; the previous text of an edited comment is not kept; deleted with the photo or the author's account | Whoever can see the photo; hidden while reported (author and admins only). Not possible on "only me" photos |
| Thumbnail and the photo's place name sent for recognition | Upload; place name from the photo's city or the spot the owner chose (never coordinates) | Sent to Gemini, not stored there by us | Google (processor) |
| Dish name sent to find recipes; up to 3 recipe pages shown | Uploader's chosen dish | Sent to Gemini with Google Search grounding; the results are shown, not stored | Google (processor) |
| Place-search text ("Bangkok") | Owner | Sent to Geoapify via our server, not stored (Nominatim until 28 Nov) | Geoapify (processor; EU-only endpoint since 4 Dec, DPA confirmed by Geoapify 5 Dec) |
| Location rounded to 1 decimal (~11 km), to find the nearest city | Photo EXIF (rounded in the browser and again on our server) | Sent to Geoapify via our server; the city found is cached 30 days with no user (added 27 Nov, F1c; Geoapify since 28 Nov) | Geoapify (processor, EU) |
| Map area viewed | Viewer's browser | Tile requests to Protomaps | Protomaps/Cloudflare (no photo data) |

Data subjects: users who upload; friends and group members who view. Possibly people who appear in photos (see risk 5).

## 2. Necessity and proportionality

- The map is the feature; a location per photo is necessary. City level is enough for "food around the world", so it is the default; exact spots only by choice.
- Exact GPS is not kept when it isn't needed (read in the browser, discarded).
- The same Gemini call also checks the photo for explicit or hateful content (ADR 0017 step (e)); the photo is hidden from others until it passes and a flagged photo is held for an admin (readable by its owner and admins only).
- Only a thumbnail and the place name already on the photo go to Gemini (never coordinates); only the dish is asked for. An automatic dish is labelled "AI estimate" and the owner can keep, replace or remove it.
- Lawful basis: contract (providing the feature the user turns on and uses). Each photo is added deliberately; nothing is collected in the background.
- Retention: until the owner deletes the photo or their account. No copies in logs.

## 3. Risks and measures

| # | Risk | Likelihood / impact before | Measures | After |
|---|---|---|---|---|
| 1 | **Home or workplace revealed** by pins of meals eaten at home or near work | Likely / high | City-level default; exact spot only when chosen per photo, with a warning; photos taken within a chosen "home area" can be flagged in the browser before upload (F1 option); owner sees their map exactly as others do | Unlikely / medium |
| 2 | **Travel patterns and routines** (where someone is, when) | Possible / medium | Date only, no time; visibility per photo; "Only me" option; no live location, nothing automatic | Unlikely / low |
| 3 | **Photos seen by the wrong people** | Possible / high | RLS on table and storage; private bucket with short-lived signed URLs; visibility checked in the database, not the app; tests on a scratch Postgres for every policy (as for Social) | Unlikely / medium |
| 4 | **Metadata leaking** (GPS, camera, phone model) in stored files | Likely / medium | Browser re-encodes images, which drops all EXIF/XMP; a check in F1 refuses a stored file that still has GPS | Unlikely / low |
| 5 | **Other people in photos** (faces at the table) | Possible / medium | App asks for food photos only; Gemini instructed to describe only food; no face detection, no tagging; owner can delete any photo; anyone shown can ask the owner or us to remove it | Possible / low |
| 6 | **Processors** see data (Gemini, Geoapify, Protomaps) | Certain / low | Minimum sent: thumbnail, a dish name, a search phrase, map areas; named in the privacy policy. Gemini is used as a Paid Service: under the Gemini API terms (23 Mar 2026) Google doesn't use prompts or responses to improve its products, and logs them for a limited time only to detect misuse and for legal reasons; with Google Search grounding, Google keeps prompt and output for 30 days to build the results. Grounding links and suggestions are shown, never stored or fetched by the app | Certain / low |
| 7 | **Storage limits / cost** lead to deletions or overruns | Possible / low | Per-person cap (300 photos to start); shrunk files; monitoring before F1 | Unlikely / low |
| 8 | **Account takeover** exposes someone's map | Unlikely / high | Google sign-in only; invite-only app; visibility limits what any account sees | Unlikely / medium |
| 9 | **Comments** reveal personal details or abuse (ADR 0035) | Possible / medium | Same audience as the photo, never wider; browser refuses emails and phone numbers; 500 characters; 30 comments an hour per person; report hides a comment until an admin decides; author, photo owner, group creator and admins can delete; deleted with the photo or account | Unlikely / low |

## 4. Rights

- Access/export: a person's photos and pins are included in the data export (rollout phase 8; until then on request).
- Erasure: delete per photo in the app; account deletion removes all photos and files (CASCADE + storage cleanup).
- Objection: anyone appearing in a photo can ask for removal through the data-request procedure.

## 5. Outcome

Residual risk is acceptable **if** the measures above are built into F1–F2, the privacy policy and record of processing are updated before F1 ships, and the per-photo visibility and city-level defaults are kept. Re-assess before opening the feature beyond the two deciders' households and friends, or if exact GPS by default is ever considered.

| Reviewer | Decision | Date |
|---|---|---|
| Chris | Approved | 2026-11-26 |
| David | Approved | 2026-11-26 |
