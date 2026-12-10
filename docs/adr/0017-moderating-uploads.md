# 0017. Moderating uploaded content: check at upload, report afterwards

- Status: Accepted (2026-12-07) — see Decisions on the open questions; question 4 still needs legal advice
- Date: 2026-12-06
- Deciders: Chris, David
- Related: ADR 0008 (shared catalogue), ADR 0011 (groups), ADR 0012 (food map), ADR 0013 (cookbook photos), ADR 0016 (prompt injection), terms of use (migration 20261203000001)

## Context

The terms of use already say what may not be uploaded: copyrighted material such as whole cookbooks, other people's photos or personal details, and anything illegal, hateful or offensive. They promise takedowns on request. Nothing enforces them yet, and the only way to report something is email.

What can reach other users today:

- **Recipes** (PDFs, links, cookbook photos): hidden until `parse-recipe` succeeds, but it succeeds for anything Gemini can turn into a name and an ingredient. A non-recipe or an offensive document can end up in the shared catalogue.
- **Original PDFs are stored exactly as uploaded** and every signed-in user can open them (`recipe-pdfs` read policy). That includes the file's hidden details (author name, software) and anything printed on it: an order confirmation uploaded by mistake shows its name and address to everyone.
- **Photos** (cookbook pages, food photos) are redrawn in the browser before upload, which drops hidden data and GPS. Their content is not checked; food photos are visible to others straight away (ADR 0012).
- **Covers and photos from links** are fetched from the page and never seen by Gemini.
- **Comments** have length and rate limits only.
- **Rejected recipes keep their files**: `cleanup-recipes` deletes `failed` recipes after 48 hours, not `rejected` ones.

ADR 0016 stops a tricked Gemini from planting links, markup or fields. This record is about content that is unwanted without any trickery: not a recipe, explicit, illegal or someone's personal data.

## Decision

Two layers, because neither is enough alone: **automatic checks at upload** catch the obvious, using the Gemini calls that already happen; **reports afterwards** catch what gets through, and give people a way in that isn't email.

1. **What belongs in the catalogue**: recipes. *Open question 1* settles the edges.
2. **Checks at upload**, all in Gemini replies we already ask for:
   - `is_recipe`: false ends as `rejected` with `not_a_recipe`;
   - explicit safety settings (block medium and above: sexual, harassment, hate, dangerous); a block, or `content_ok: false`, ends as `flagged` with `unsafe_content` for an admin to review (rule 3a);
   - `personal_data`: names with addresses, phone numbers, email addresses, order or account numbers (a recipe author or brand does not count); true ends as `rejected` with `personal_data` and asks for a clean copy;
   - none of these is retried.
3. **Rejected uploads lose their files** with the existing 48-hour cleanup, which is extended to `rejected`. `personal_data` files are deleted straight away.
   - 3a. **Unsafe content is never deleted automatically.** A `flagged` upload is readable by admins only (its row and its files) and its uploader sees "Under review" and cannot delete it. An admin **approves** it (read again without the content checks), **removes** it (files deleted at once, the uploader sees "Removed"), or puts it **on hold** (`held`: files kept, never cleaned up, the uploader still sees "Under review"; for content that must be reported, *open question 4*). Admins decide on the **Review uploads** page (`/admin/review`, in the account menu, with the number waiting; a red dot on an admin's avatar shows when anything is flagged); in admin mode a flagged card in the catalogue links there. Every decision goes in the audit log with an optional note.
   - 3b. **Only `ready` recipes are readable by others**, in the database, not only in the app: any other status is readable by its uploader and admins only.
4. **Nothing shows to others before it is checked.** Recipes already work this way. Food photos follow (step (e), decided 9 Dec 2026): the `suggest-dish` call also applies Gemini's safety settings and asks `content_ok`. `food_photos.check_status` is `pending` (new; only the owner sees it), `ok` (shown to the people it is shared with) or `held` (Gemini flagged it: readable by the owner and admins, not deletable by the owner, like rule 3a). If the check cannot run (Gemini down or no clear answer) the photo stays `pending` and the app asks again when the owner opens their photos. A photo an admin approved is never held again. One policy on `food_photos` decides visibility for the files, linked recipes and view counts too (migration 20261209000003). Held photos are decided on the Review uploads page, in a Food photos section (migration 20261209000004, `review_food_photo`): **approve** makes the photo `ok`; **remove** sets `removed`, deletes its files at once and leaves the row so its owner sees "Removed: it broke the terms of use" (and can delete the tile). There is no separate hold for photos: a held photo is never cleaned up automatically, so it stays until decided. Decisions are audit-logged (`food_photo.review_approve`, `food_photo.review_remove`, with an optional note); held photos count toward the red dot and the number in the account menu. **Link imports** (step (e) part 3, 9 Dec 2026): the cover and step or page photos fetched from a recipe site are sent to Gemini together (an extra call or a few, up to 8 images or 12 MB each) with the same safety settings and `content_ok` question, before they are kept. Flagged: the recipe becomes `flagged` (`unsafe_content`) with its images stored but readable by admins only, and the Review page's Open button opens its cover and page photos; unclear (Gemini failed or gave no clear answer): the recipe is added without the cover and step photos and nothing unchecked is kept, and a Reparse can fetch them again; an admin-approved recipe skips the check. The same check for profile pictures follows when profile pages get uploads.
5. **Original PDFs are opened only by their uploader and admins** (decided 9 Dec 2026, step (d)); everyone else sees the extracted recipe with its cover and step pictures. A PDF is a program-like file: it can carry scripts, launch actions, attached files, links that look like part of the recipe, and data aimed at bugs in PDF readers. In the app it is shown by the browser's own viewer on Supabase's domain, which keeps it away from the app, but anyone can download it and open it in a full PDF reader. So the original can be opened only by its uploader and admins (Reparse still reads it); page pictures for everyone else were proposed first and not built. Two hardening steps apply either way:
   - `pdf.js` is called with `isEvalSupported: false` (no generated code while reading fonts, the route of a past `pdf.js` exploit);
   - the browser checks that a file starts with `%PDF` before uploading it, so a renamed file is never stored (parse-recipe already refuses it, but only after storing).
6. **Report button** on recipes, food photos and comments (step (f) part 1, 9 Dec 2026, covers recipes: one report per person per recipe; at most 10 reports per person per 24 hours so one person cannot hide many recipes; a reported recipe moves to `held` with `reported_at` set, so its row, files and comments are readable by the uploader and admins only and the uploader sees "Under review"; admins on the Review uploads page choose Keep (back to `ready`) or Remove (files deleted, the uploader sees it was removed); the red dot and count in the account menu include reported recipes; email to admins and suspending an account follow in part 3, migration 20261209000005. Part 2, same day, migration 20261209000006: food photos and public comments. The same 10-a-day limit is shared by all kinds of report (`private.reports_today`). A reported photo moves to `check_status = 'held'` with `food_photos.reported_at` set, so it is hidden like a flagged one and shows in the Food photos section of Review uploads, where Approve / Remove (`review_food_photo`) decide it. A reported public comment gets `recipe_comments.hidden_at`; only its author, who sees "Under review", and admins read it until Keep or Remove (`review_comment_report`). Reports of photos and comments are in `content_reports`, readable by admins only. Group comments cannot be reported yet, since only members see them. Part 3a, 9-10 Dec 2026, migration 20261209000007: the **email to admins**. After a report succeeds the app calls the `notify-report` Edge Function, which claims the caller's reports that have no `notified_at` and sends one email per report to every admin through Resend, one message each. The email says only that something was reported and links to Review uploads; it has no names, reasons or content. A failed send is undone and retried at that person's next report. Remove-and-suspend follows as part 3b): one report per person per item, with a reason (not a recipe, explicit, illegal, personal data, copyright, other). Stored in a table only the reporter (insert) and admins (read) can reach. An item is **hidden automatically** after reports from *N* different people (*open question 3*) until an admin decides. The uploader is told what was removed and why.
7. **Admin queue**: reported and auto-hidden items, with keep, remove, and remove-and-suspend-account. Every decision is recorded in the audit log (`private.audit_events`).
8. **Terms of use and privacy page** say what is checked automatically, that Gemini also looks for personal data, how to report, and what happens on removal.
9. **Built in steps**, each its own PR: (a) this ADR; (b) PDF hardening: `isEvalSupported: false` and the `%PDF` check before upload (needs no open question); (c) `is_recipe`, safety settings, `not_a_recipe` / `unsafe_content`, cleanup of rejected files, the read lockdown (3b) and the admin review of flagged uploads (3a), the first part of the admin queue; (d) PDFs as pictures for everyone but the uploader, and the personal-data check; (e) image checks and food photos hidden until checked; (f) reports, auto-hide and the admin queue; (g) terms and privacy page. (c) and (d) need answers to open questions 1, 2 and 4; (f) needs 3 and 5.

## Open questions

1. **What counts as a recipe?** Drinks, sauces, meal plans, baby food? *Suggestion*: anything with ingredients and steps for something to eat or drink; meal plans no.
2. **Who may open the original PDF?** Today everyone. Options: keep that and rely on the checks; everyone else sees page pictures (rule 5); or everyone else sees only the extracted recipe. *Suggestion*: page pictures. It removes the file-borne risks (scripts, links, attachments, hidden details) while people still see the original card; text in pictures can't be selected, and storage grows. It changes ADR 0008 and the recipe page for everyone but the uploader.
3. **How many reports hide an item?** *Suggestion*: 2 different people, or 1 report of illegal content; admins can always hide at once.
4. **Illegal content.** Child sexual abuse material must not be simply deleted: keep it out of sight, record it, and report it to the authorities (in the Netherlands: the Meldpunt Kinderporno / Offlimits). Other illegal content: remove and record. *Check with someone who knows the law*: whether the EU Digital Services Act applies to a small invite-only app like this, and if so what it requires (a notice-and-action route, a statement of reasons to the uploader).
5. **Who reviews reports, and how fast?** *Suggestion*: admins (`user_roles.is_admin`), with an email to admins on each new report.

## Decisions on the open questions (2026-12-07)

1. **What counts as a recipe**: ingredients and steps for something to eat or drink (drinks, sauces and baby food included); meal plans are not.
2. **Who may open the original PDF** (decided 2026-12-09): only the uploader and admins. Everyone else sees the extracted recipe with its cover and step pictures. Enforced by a storage read policy on `recipes/<uid>/…` (migration 20261209000002) and by the app hiding the PDF tab (`canOpenOriginalPdf` in `src/lib/recipeAccess.js`). Covers, step pictures and cookbook page photos stay readable by signed-in users unless the file is under review.
3. **How many reports hide an item**: one report hides it until an admin decides.
4. **Illegal content**: still needs legal advice. Meanwhile unsafe content is never deleted automatically (rule 3a): an admin decides, and can hold an upload so it is kept out of sight while it is reported.
5. **Who reviews**: admins (`user_roles.is_admin`), with an email to admins on each new report (step f).

## Consequences

- **Some good uploads are rejected**: Gemini's checks are not perfect. The uploader sees the reason; *open question 5*'s admins can restore a recipe.
- **Gemini looks for personal data** in what it already reads. No new processor, but the privacy page must say so.
- **Reporting adds a table, RLS policies, functions and an admin screen**, the largest step; it can ship after the automatic checks.
- **If open question 2 restricts originals**, the recipe page changes for everyone but the uploader, and ADR 0008 needs a note.
- **README** gains the new rejection reasons, the reports table and the admin queue.

## Alternatives considered

- **An admin approves every upload before anyone sees it**: feasible while the app is small and invite-only, but slows every upload and depends on someone being around. Could be a temporary setting if abuse appears.
- **A dedicated moderation service** (an image safety API, hash matching for known abuse images): a new processor for the privacy page and another key. Worth revisiting if the user base grows or Gemini's checks prove too weak.
- **Reports only, no automatic checks**: every bad upload would be seen by someone before it is removed.
- **Strip personal data from PDFs instead of rejecting**: text in a PDF can't be reliably removed without breaking the page; asking for a clean copy is simpler and safer.
- **Rebuild PDFs without their dangerous parts** (scripts, actions, attachments, metadata) and keep showing a PDF: PDFs have many ways to hide these, and missing one leaves the risk in place; pictures leave nothing to miss.
- **Virus-scan uploads**: needs its own server, and scanners catch few PDF exploits.
