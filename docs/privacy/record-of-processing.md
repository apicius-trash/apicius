# Record of processing

Apicius (formerly Hello Fresh Trash) is an invite-only app. This record lists what personal data it processes, why, where it goes and how long it is kept, in the spirit of GDPR Article 30. It is an engineering record, not legal advice.

- **Controllers:** Chris and David, joint maintainers
- **Contact:** apicius_trash@proton.me
- **Data requests:** see [data-requests.md](data-requests.md)
- **Last reviewed:** 2026-11-28

Rows marked **Planned** belong to the AH weekly shop feature and apply once it ships.

## Processing activities

| Activity | Data subjects | Personal data | Purpose | Lawful basis | Retention |
|---|---|---|---|---|---|
| Sign-in and access control | Invited users | Name, email, profile picture URL (from Google), allowlist entry | Identify users, restrict access to invitees | Contract (providing the app) | While the account is active; deleted within 30 days of a deletion request |
| Recipe catalogue | Invited users | Uploader name shown on recipes, uploaded PDFs; links to recipe pages and their stored cover photos; cookbook page photos (up to 4 per recipe, file metadata removed in the browser; ADR 0013) | Shared recipe catalogue with attribution | Contract | While the account is active; failed uploads deleted after 48 hours |
| Shopping list and display preferences | Invited users | Recipe selections, adjusted quantities, unit preferences | Build a shopping list from chosen recipes | Contract | While the account is active |
| Invites, friends and recipe shares | Invited people (before and after they sign in); users | Invitee email, who invited them, created / expiry / used / revoked dates; friend requests and friendships (two user IDs and a date); shared recipe, sender, recipient, optional note (280 characters), seen date, the group it was shared in (if any) | Let users invite people and recommend recipes to friends (docs/adr/0008) | Contract (users); legitimate interest (the invitee's email, so the person who knows them can let them in) | Unused invites deleted once expired (30 days) or revoked; the rest while both accounts exist |
| Reports of recipes, food photos and public comments (ADR 0017, 9 Dec 2026) | Invited users who report; uploaders of reported items | Reporter id, reason, time; the reported recipe, photo or comment | Keep unacceptable content out of the shared catalogue; let admins decide | Legitimate interest (safety of the app) | Deleted with the recipe, photo or comment, or the reporter's account |
| Social groups | Users | Group name, who made it and when; members (user IDs, date added, date they saw they were added). Members see each other's names and pictures | Let users group friends to share recipes and talk about them together (docs/adr/0011) | Contract | While the group exists; a member is removed when they leave, are removed or delete their account; deleting the group or the creator's account deletes it |
| Group comments on recipes | Users | Comment text (up to 500 characters), author, group, recipe, date | Let group members talk about recipes together (docs/adr/0011) | Contract | While the group exists; deleted by the author or the group's creator, or with the group, the recipe or the author's account |
| Public comments on recipes | Users | Comment text (up to 500 characters), author, recipe, date; when the recipe's uploader last looked at their comment alerts | Let all users talk about recipes (4 Dec 2026) | Contract | Until the author, the recipe's uploader or an admin deletes it, or the recipe or author's account is deleted |
| Recipes cooked (ADR 0014) | Users | Possible cooks noticed on the recipe page: person, household, recipe, date, how noticed (wake_lock / long_view), minutes on screen, minutes with the screen kept on, interaction windows, in this week's list, phone or computer; later the answer (yes / no / expired) and an optional 1–5 rating. No viewing history | Show how often recipes are cooked and how they are rated; tune the detection | Legitimate interest (minimal data, can be answered No; to confirm in review) | Until the person or the recipe is deleted |
| Recipe edits and copies (ADR 0015) | Users | Who last edited a recipe and when; edited copies of recipes (name, ingredients, times; the copy's owner), visible only to the owner, their household and friends they share it with | Let people correct recipes and keep their own versions | Contract (a feature the user asks for) — to confirm in review | Until the copy, the recipe or the person is deleted (a copy stays when the original is deleted) |
| Food photos (food map) | Users; friends and group members who view | Shrunk photo and thumbnail with no file metadata; place (nearest city by default, or an exact spot the owner chose) with its coordinates; date taken (no time); visibility (friends, a group, only me); owner; the dish (Gemini's most likely suggestion as an "AI estimate", or the owner's choice: name, cuisine, country) and, seen only by the owner until they choose, Gemini's up to 3 suggestions; recipes the owner linked to the photo (food_photo_recipes). Who opened a photo (food_photo_views; one row per person per photo, readable by nobody) and the number of viewers. For the city lookup: the location rounded to 1 decimal, and any place-search text typed | Show users' food photos to the friends or group they choose, on a map (docs/adr/0012, DPIA docs/privacy/dpia-food-map.md) | Consent (optional feature; each photo added by the user) | Until the user deletes the photo or their account (300 photos per person). Cities found for rounded locations: 30 days, with no user. Search text: not stored. Hourly lookup counts: 1 day. Dish suggestions: until the owner chooses a dish or deletes the photo. Views: until the photo or the viewer's account is deleted |
| Households | Household members | Household name, membership, role; the household's recipe picks and list adjustments; this week's recipes (recipe, servings, swap, when and how saved, who saved it; replaced by each save) | Share shopping data within a household | Contract | While the household exists |
| Albert Heijn link | The member who links AH | Envelope-encrypted AH refresh token, link status, linked and last-used dates, who linked; who switched AH on for the household and when, and when the household first opened the weekly preview. No AH member ID, no access tokens, no password | Write shopping list lines to the household's AH account | Consent (explicit opt-in on the Automated ordering tab, revocable by unlinking) | Until unlinked; deleted immediately on unlink and with the household |
| This week's preview | Household members | The household's current AH shopping list (items, quantities, ticked or not, including items added in the AH app), read through the link when a member asks for the preview | Show what the weekly shop would change before anything is sent | Consent (part of the AH link) | Not stored: shown in the member's browser and discarded. Products seen in staple searches go to the product cache, which holds no personal data |
| Staples | Household members | Staple name, pinned AH product or search term, quantity, how often, stock-up settings, skip/pause, last added and stocked-until dates, who added it | Build the weekly AH list | Consent (part of the AH link) | While the household exists; deleted when removed or with the household |
| Ingredient mappings | Household members | Per recipe ingredient: the AH product the household buys for it, or that it is always at home; who added it | Build the weekly AH list | Consent (part of the AH link) | While the household exists; deleted when removed or with the household |
| Sends to AH (weekly runs) | Household members | Per send: week, who sent it, when, status; per line: product or free-text item, action, quantities, where it came from, outcome and error code (no AH error text) | Apply the weekly list to the household's AH account and show what happened | Consent (part of the AH link); sending only by the household owner after confirming | 12 weeks (nightly purge, see below); deleted with the household |
| **Planned:** Push notifications | Users who allow them | Push endpoint and keys per device | Weekly prompt, list ready, re-link alerts | Consent (browser permission) | Until revoked or the endpoint returns 410 |
| Audit log | Household members | Actor, action, time (no shopping contents) | Security and accountability | Legitimate interest | 12 months; actor removed when a member is erased |
| Data-request log | Requesters | Request type, dates, outcome (no request contents) | Show requests were handled on time | Legal obligation | 3 years |

Retention is enforced by a nightly job (`private.run_retention`, scheduled with pg_cron, migration 20261121000004) for weekly runs (12 weeks), the audit log (12 months), the data-request log (3 years) and unused invites; each run logs only counts. A second nightly job (`private.purge_place_search`, migration 20261127000002) deletes cached cities after 30 days and lookup counts after a day.

Shopping data can reveal sensitive traits by inference (diet, religion, health, pregnancy). It is treated as potentially sensitive: kept minimal, never shared, never analysed for profiling. Past AH orders and receipts are out of scope until a data protection impact assessment has been done.

## Processors and recipients

| Party | Role | Data | Location |
|---|---|---|---|
| Supabase | Processor: database, auth, storage, Edge Functions | All app data | EU: West EU (Ireland), both production and preview |
| Vercel | Processor: frontend hosting | Request metadata (IP, user agent) | Global edge network |
| Google | Sign-in provider | Name, email, picture at sign-in | Global |
| Google (Gemini API) | Processor: recipe PDF and web-page parsing (page text, or the link via url_context); suggesting protein swaps (recipe content only); translating staple product searches into Dutch; finding AH's product name for an ingredient with Google Search grounding (Suggest AH products); suggesting the dish in a food photo (no search grounding; with the photo's place name as a hint); finding recipe pages for a photo's dish with Google Search grounding (dish name, cuisine and country only; results shown, not stored) | Uploaded recipe PDFs; staple search words and ingredient names (no user data); food photo thumbnails (400 px, no file metadata, no user ID) with the photo's place name (no coordinates) | Global |
| Apple, Google, Mozilla push services | Deliver push messages (**planned**) | Encrypted push payload with no item names | Global |
| Geoapify (KEPTAGO LTD, Cyprus) | Processor: place search for food photos, through our server (since 28 Nov 2026; replaced OpenStreetMap's Nominatim, which blocked Supabase's servers). DPA: Geoapify's Art. 28 DPA, revision 2024/08/15, part of the account terms; requested 4 Dec 2026 and confirmed in writing by Geoapify on 5 Dec 2026 (copy kept outside the repo). Calls go to the EU-only endpoint api-eu.geoapify.com (DPA Appendix 3) since 4 Dec 2026 | A location rounded to 1 decimal (~11 km), or the place-search text typed; our server's IP. No user ID, photo or exact location | EU data centres |
| Albert Heijn | Recipient at the user's request | Shopping list lines written to the user's own AH account | Netherlands |
| Protomaps (api.protomaps.com) | Third party the browser contacts directly: map tiles for the food map | Request metadata (IP address, user agent) and which map areas are viewed; no photos, places or user IDs. Key restricted to our sites | Global CDN |
| Albert Heijn image server (static.ah.nl) | Third party the browser contacts directly | Request metadata (IP address, user agent) when a product photo is shown; no referrer, no app data | Netherlands / AH's CDN |

**To check:** transfer mechanisms (EU-US Data Privacy Framework or Standard Contractual Clauses) for Vercel, Google and the push services. (Done: Geoapify's DPA, confirmed 5 Dec 2026. The OpenStreetMap Foundation is no longer used; the EU adequacy decision for the UK was confirmed in force on 27 Nov 2026.)

## Security measures

- TLS for all traffic; Supabase encryption at rest.
- Row Level Security on every table; household data checked through one membership function ([ADR 0001](../adr/0001-household-ownership.md)).
- Credentials and audit data in a `private` schema the API does not expose ([ADR 0002](../adr/0002-private-schema.md)).
- Retailer refresh tokens envelope-encrypted, never logged or sent to the browser ([ADR 0003](../adr/0003-retailer-token-handling.md)).
- Preview environment never holds real retailer tokens ([ADR 0004](../adr/0004-retailer-adapter.md)).
- Service role key only in Edge Functions; production credentials only in Vercel and Supabase.
