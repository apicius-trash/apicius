# 0017. Moderating uploaded content: check at upload, report afterwards

- Status: Proposed — open questions below need Chris and David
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
   - explicit safety settings (block medium and above: sexual, harassment, hate, dangerous); a block, or `content_ok: false` for the pages or photos, ends as `rejected` with `unsafe_content`;
   - `personal_data`: names with addresses, phone numbers, email addresses, order or account numbers (a recipe author or brand does not count); true ends as `rejected` with `personal_data` and asks for a clean copy;
   - none of these is retried.
3. **Rejected uploads lose their files.** `unsafe_content` and `personal_data` files are deleted straight away (subject to *open question 4*), the others with the existing 48-hour cleanup, which is extended to `rejected`.
4. **Nothing shows to others before it is checked.** Recipes already work this way. Food photos follow: visible to their owner only until `suggest-dish` (or a check alongside it) has passed them.
5. **A PDF someone else made reaches other users only as pictures** (proposed answer to *open question 2*). A PDF is a program-like file: it can carry scripts, launch actions, attached files, links that look like part of the recipe, and data aimed at bugs in PDF readers. In the app it is shown by the browser's own viewer on Supabase's domain, which keeps it away from the app, but anyone can download it and open it in a full PDF reader. So:
   - at upload, the browser draws every page as a JPEG with `pdf.js` (it already draws the cover and step pictures), stored beside the PDF like cookbook photos (`pages/<uploader>/<recipe>/<n>.jpg`); everyone but the uploader sees those pictures. Pictures carry no scripts, links, attachments or hidden details (this is often called content disarm and reconstruction);
   - the original PDF can be opened only by its uploader and admins (Reparse still reads it);
   - two hardening steps that apply either way: `pdf.js` is called with `isEvalSupported: false` (no generated code while reading fonts, the route of a past `pdf.js` exploit), and the browser checks that a file starts with `%PDF` before uploading it, so a renamed file is never stored (parse-recipe already refuses it, but only after storing).
6. **Report button** on recipes, food photos and comments: one report per person per item, with a reason (not a recipe, explicit, illegal, personal data, copyright, other). Stored in a table only the reporter (insert) and admins (read) can reach. An item is **hidden automatically** after reports from *N* different people (*open question 3*) until an admin decides. The uploader is told what was removed and why.
7. **Admin queue**: reported and auto-hidden items, with keep, remove, and remove-and-suspend-account. Every decision is recorded in the audit log (`private.audit_events`).
8. **Terms of use and privacy page** say what is checked automatically, that Gemini also looks for personal data, how to report, and what happens on removal.
9. **Built in steps**, each its own PR: (a) this ADR; (b) PDF hardening: `isEvalSupported: false` and the `%PDF` check before upload (needs no open question); (c) `is_recipe`, safety settings, `not_a_recipe` / `unsafe_content`, and cleanup of rejected files; (d) PDFs as pictures for everyone but the uploader, and the personal-data check; (e) image checks and food photos hidden until checked; (f) reports, auto-hide and the admin queue; (g) terms and privacy page. (c) and (d) need answers to open questions 1, 2 and 4; (f) needs 3 and 5.

## Open questions

1. **What counts as a recipe?** Drinks, sauces, meal plans, baby food? *Suggestion*: anything with ingredients and steps for something to eat or drink; meal plans no.
2. **Who may open the original PDF?** Today everyone. Options: keep that and rely on the checks; everyone else sees page pictures (rule 5); or everyone else sees only the extracted recipe. *Suggestion*: page pictures. It removes the file-borne risks (scripts, links, attachments, hidden details) while people still see the original card; text in pictures can't be selected, and storage grows. It changes ADR 0008 and the recipe page for everyone but the uploader.
3. **How many reports hide an item?** *Suggestion*: 2 different people, or 1 report of illegal content; admins can always hide at once.
4. **Illegal content.** Child sexual abuse material must not be simply deleted: keep it out of sight, record it, and report it to the authorities (in the Netherlands: the Meldpunt Kinderporno / Offlimits). Other illegal content: remove and record. *Check with someone who knows the law*: whether the EU Digital Services Act applies to a small invite-only app like this, and if so what it requires (a notice-and-action route, a statement of reasons to the uploader).
5. **Who reviews reports, and how fast?** *Suggestion*: admins (`user_roles.is_admin`), with an email to admins on each new report.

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
