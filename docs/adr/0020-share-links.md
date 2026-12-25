# 0020. Share a recipe with a link for people outside the app

- Status: Proposed (Chris decided 12 Dec 2026; David to review)
- Date: 2026-12-12
- Deciders: Chris
- Related: ADR 0008 (shared catalogue, sharing with friends), ADR 0015 (private copies), ADR 0017 (moderation, suspension, original files only for uploader and admins), ADR 0016 (cleaning Gemini output)

## Context

Sharing a recipe works only between members (ADR 0008). People want to send a recipe to someone who is not in the app, and the app is invite-only. A link has to show that person the recipe, and let them ask to join, without opening the app or the catalogue to the public.

## Decision

1. **A Link section in the Share panel** on the recipe page. The sharer creates a link, copies it, and can switch it off at any time. One active link per recipe per person; creating it again while one is active shows the same link.
2. **Which recipes** (Chris, 12 Dec): any recipe the sharer can open, including cookbook-photo recipes and their own private copies (ADR 0015). This is the widest option and publishes other people's uploads to anyone with the link; points 5 and 6 limit the harm.
3. **A link lasts 30 days** and can be revoked. A new link starts a new 30 days. At most 20 links created per person per 24 hours.
4. **What the visitor sees** (Chris, 12 Dec): only that recipe, read-only: name, **cover photo (always, whoever uploaded it)**, times, servings, ingredients, steps, nutrition, the source name, and "Shared by a friend" (the sharer's name is **not** shown). Never the original PDF, cookbook page photos, step photos, comments, other recipes, or anything about other people. The page is `/r/<token>`, outside sign-in.
5. **Links die when the recipe cannot be shown**: recipe not ready, held, reported or removed, or its owner suspended (ADR 0017); also when revoked or expired. The page then says the link no longer works, whatever the reason.
6. **No guessing, no search engines**: the token is 64 hex characters built from two random UUIDs from the database's random generator (about 244 random bits); the page and its data function answer with `noindex` and `no-referrer`; the data function is rate limited per address.
7. **How a visitor joins** (Chris, 12 Dec): they enter their email on the page. That makes a **normal invite from the sharer** (the same rules as `create_invite`: 5 invites per sharer per 24 hours, the usual invitation email). The app stays invite-only. The page answers the same way whether or not the address already has an account, so it cannot be used to find out who is a member.
8. **Public functions**: two Edge Functions run without sign-in (`shared-recipe`: token → the public view; `invite-from-link`: token + email → invite), deployed with `--no-verify-jwt`, using the service role only inside the function. What the public view may contain is one tested whitelist in `supabase/functions/_shared`, so a new recipe column is never published by accident. The cover is given as a short-lived signed URL (the bucket stays private).
9. **Database**: `recipe_links` (token, recipe, created_by, created_at, expires_at, revoked_at) with RLS: a person reads and revokes only their own links through functions (`create_recipe_link`, `revoke_recipe_link`); nothing else reads the table except the service role. `create_invite_for(inviter, email)` is callable by the service role only.
10. **Terms and privacy** are updated (the terms version changes, so everyone accepts again): a link is public to anyone who has it; you are responsible for what you share; what the public page shows; visitors' data (the address used to rate-limit, the email typed to join); the record of processing gets a row.
11. **Built in steps**, each its own PR: (a) this ADR; (b) migration; (c) tested shared code; (d) the two functions; (e) the public page and the Share panel section; (f) Terms, privacy and record of processing.

## Consequences

- A recipe from a cookbook or a website can be read by anyone with a link, including the cover, which for link imports is the other site's photo. Chris accepted this risk (12 Dec); the other protections do not remove it. If a rights holder objects, an admin can remove the recipe, and its links stop working (point 5).
- Revoking a link stops new visitors only; whatever someone already saw or saved stays with them.
- A person with a link can send up to 5 invites a day in the sharer's name through the join form, because those count as the sharer's invites. The email says who invited them (the existing invitation email).
- Ended links are deleted 30 days after they end (nightly job), so the privacy policy can say how long they are kept.
- Visitors' addresses are processed only to rate limit; nothing about visitors is stored beyond a typed email that becomes an invite.
- No new processor.
- 25 Dec 2026: the sharer's first name now shows in the join box (see Alternatives considered). This is something about a person on a public page, so David and Chris should decide whether it needs everyone to accept the terms again (TERMS_VERSION in `src/lib/terms.js`); it was left as it is.
- 25 Dec 2026: the sharer is told in the app when someone asks for an invite from a recipe or menu link (decided by Chris, no email). The request shows in the Social tab's "New friends" card as "Someone asked for an invite from your <name> link", for 30 days, and goes when the person joins (the "joined" alert takes over) or the invite is revoked. It names the recipe or menu, never the address. `invites.requested_via` ('recipe' or 'menu') and `invites.requested_label` (the name at that moment, up to 80 characters) hold it; only the sharer can see them. Nothing new about visitors is stored beyond the name of the thing they were looking at, and the terms version does not change.
- 17 Dec 2026: ADR 0029 adds the recipe's saved protein swap options to the public view (the whitelist in point 8 grows by `diet` and those options). Nothing about people is added, so the terms version does not change.

## Alternatives considered

- **Show the sharer's name** ("Shared by Chris"): rejected (Chris, 12 Dec); the page says "a friend". **Reversed in part 25 Dec 2026** (Chris): the join box shows the sharer's **first name only** ("Everyone here was brought by a friend. Anna is part of Apicius… Ask Anna to bring you in."), and "your friend" when they have no name. It is the first word of the profile name, sent by shared-recipe and shared-menu as `shared_by` (not for chat previews, which still show no name). The privacy policy says so. The terms version was not changed.
- **Cover only when the sharer uploaded it**: rejected (Chris, 12 Dec); the cover always shows.
- **Only the sharer's own uploads**, or **no cookbook-photo recipes**: rejected (Chris, 12 Dec) in favour of any recipe the sharer can open.
- **A preview mode of the whole app with sample data**: more to build and keep current; the recipe page plus Join is enough for now.
- **Anyone with the link can sign in**: opens the app to strangers if a link is posted publicly.
- **A page that only says "ask for an invite"**: no way for the visitor to act.
