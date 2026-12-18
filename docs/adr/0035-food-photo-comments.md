# 0035. Food map: comments on photos

- Status: Proposed (Chris decided what it does, 18 Dec 2026; design below written 18 Dec 2026; David to review)
- Date: 2026-12-18
- Deciders: Chris
- Related: ADR 0011 (groups and recipe comments), ADR 0012 (food map), ADR 0017 (upload checks, reports), migrations `20261126000003_group_comments`, `20261204000001_public_comments`, `20261204000002_comment_alerts`, `20261209000006_report_photos_and_comments`

## Context

People can comment on recipes (ADR 0011, 4 Dec 2026), but not on food map photos. Chris wants friends to be able to react to a photo ("where is this?", "I want that recipe").

Chris's decisions (18 Dec 2026):

- **Who:** anyone who can see the photo can read and write comments. One flat list per photo, oldest first, no replies.
- **Writing:** 1 to 500 characters. The author can edit a comment at any time; it then shows "edited" and the old text is not kept. At most 30 comments per person per hour.
- **Deleting:** the comment's author, the photo's owner, an admin, or (on a photo shared with a group) the group's creator.
- **Reporting:** a comment can be reported like a recipe comment. One report hides it until an admin decides; the author sees it marked "Under review".
- **Alerts:** the photo's owner gets an in-app alert, in the same list as recipe comment alerts. No email.
- **Retention:** comments are deleted with the photo, and with the author's account.

## Decision

1. **A new table `food_photo_comments`:** `id`, `photo_id` (references `food_photos`, ON DELETE CASCADE), `author` (references `auth.users`, ON DELETE CASCADE), `body` (1 to 500 characters, trimmed), `created_at`, `edited_at` (null until edited), `hidden_at` (set while a report is open). Index on `(photo_id, created_at)`. RLS on, anon gets nothing.
2. **Reading follows the photo.** The select policy asks `food_photos`, so whoever may read the photo (owner, friends, group members, after the upload check) may read its comments, and nobody else. A friend who is removed, or a member who leaves, loses access at once. A comment with `hidden_at` set is readable by its author and admins only.
3. **Writes only through functions** (errors as short codes, as for recipe comments): `add_food_photo_comment(photo, body)` (the caller must be able to see the photo; 30 per hour per person, `comment_limit`), `edit_food_photo_comment(comment, body)` (author only; sets `edited_at`), `delete_food_photo_comment(comment)` (author, photo owner, admin, or the creator of the photo's group). Nobody gets INSERT, UPDATE or DELETE on the table directly.
4. **Reports reuse `content_reports`.** The table gets a third target column `photo_comment_id` (the "exactly one target" check becomes three-way, with a unique index per reporter and comment). `report_food_photo_comment(comment, reason)` is an invoker function like `report_recipe_comment`, so RLS decides who may report; the shared limit of 10 reports in 24 hours applies. The admin decision `review_comment_report` handles both kinds of comment (keep shows it again, remove deletes it) and writes the same audit actions.
5. **Alerts reuse the comment alerts.** `private.comment_alerts_for` gets a third part: comments by others on photos I own, from the last 30 days, newest first, still at most 50 in all. The returned rows get a `photo_id` and a `kind` ('recipe' or 'photo') so the app can open the right place; nothing new is stored. `comment_alerts_seen_at` is shared.
6. **App.** A "Comments" section in the photo sheet (mine and a friend's or group's, on the map and in my photos), under the dishes: the list with author names, "edited", and Delete or Report on each; a box to add one; an edit button on my own. Pure helpers (can this person delete, the character check, the "edited" label) go in `src/lib/` with tests, shared with the recipe comment rules where they are the same (`COMMENT_MAX`, `checkComment`).
7. **Privacy.** The privacy policy, the record of processing and the food map DPIA say that comments on photos are stored with the author and the time, seen by whoever can see the photo, and deleted with the photo or the account. Names shown are the display names already shown on recipe comments. A person's data export and account deletion include their photo comments.

## Consequences

Friends can talk about a photo with no new place to look: the same list, the same alerts, the same reports. More personal text is stored (comments), so the privacy texts change and the DPIA gets a short note. Reports and alerts share code with recipe comments, so the two must be changed together. A photo's owner can delete anyone's comment on it, which is intended. An edited comment keeps no history, so a reported comment that was edited afterwards shows only its new text; the admin sees what the reporter reported.

## Alternatives considered

- **Replies in threads:** more design and screens for little gain with small friend groups; can come later.
- **A separate table for reports:** a second review screen and limit for the same job; rejected.
- **Email alerts:** Chris chose in-app only, as for recipe comments.
- **Keeping comments, as "deleted user", when an account is deleted:** leaves text with no author; rejected for privacy.

## Open questions for David

- Is extending `content_reports` and `private.comment_alerts_for` (rather than copying them) acceptable?
- Should a photo owner be allowed to delete any comment on their photo? (Chris says yes.)
- Does an edited comment that was reported need extra care (for example keeping the reported text for the admin)?

## Notes

Not built yet. Planned steps: tests for the helpers, then the migration (table, RLS, functions, reports, alerts), then the photo sheet UI, then privacy texts.
