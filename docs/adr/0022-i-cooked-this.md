# 0022. "I cooked this": a button that logs a cook with a rating, a comment and photos

- Status: Proposed (Chris decided 12 Dec 2026; David to review)
- Date: 2026-12-12
- Deciders: Chris
- Related: ADR 0011 (comments), ADR 0014 (cooked counts and ratings), ADR 0015 (private copies), ADR 0017 (moderation), ADR 0021 (profile pages)

## Context

ADR 0014 notices a likely cook from how long a recipe page stays open and asks later. That works without anyone volunteering, but people who just cooked something often want to say so right away: give it stars, say how it went, show the plate. There is no way to do that today except waiting for the check-in card, and no way to add a photo of the result to the recipe itself (the food map is about places, and its photos are shared with friends or a group, not with the recipe's readers).

## Decision

1. **A button "I cooked this"** on the recipe page. It opens a small sheet with three optional parts: a rating (1 to 5 stars), a comment (up to 500 characters) and up to 3 photos. Saving with nothing filled in is allowed: it still logs the cook.
2. **A tap is a cook, and counts as a Yes.** It is stored in `recipe_cooks` with `how noticed = manual` and status `yes`, so it is in "Cooked N times", the household's own count and the average rating exactly like an answered check-in (ADR 0014 points 4, 5 and 7). Nothing in the counts code changes beyond allowing the new method.
3. **One cook per person per recipe per day** (calendar day, UTC). A second tap the same day does not add a cook: it replaces the rating, posts the new comment and adds photos up to the limit of 3 per cook.
4. **It settles automatic cooks.** If the person has a possible cook for that recipe (ADR 0014) from the last 12 hours, the tap turns that one into the Yes instead of adding another. Detection will not record a new possible cook for a recipe within 12 hours of a manual one.
5. **The comment** is posted as a normal public comment in the recipe's **Everyone** thread (same checks, limit and alert to the uploader as the check-in card, ADR 0014 point 6).
6. **Photos are recipe-only photos**, a new kind separate from food-map photos: no place, no audience choice, not on the food map or in a profile. They are:
   - resized in the browser (1600 px, thumbnail 400 px, no file metadata), as food photos are;
   - stored in a new private bucket `cook-photos` (`<owner id>/<name>.jpg`) with a row in a new table `recipe_cook_photos` (id, cook, recipe, owner, file paths, `check_status` pending / ok / held / removed, `reported_at`, created);
   - **seen by anyone who can see the recipe** once checked. A recipe's visibility rules (ready, owner not suspended, copies only for those who may read them) decide, because the photo rows are read under a policy that requires the recipe to be readable;
   - shown in a **"Cooked by" strip** on the recipe page, next to the food-map strip; an edited copy shows its original's, like the food-map strip (ADR 0015).
7. **Safety checks are the same as for food photos** (ADR 0017 step e): a new photo is `pending` and only its poster sees it ("Checking this photo"); an Edge Function `check-cook-photo` (service role) asks Gemini only whether the photo is acceptable (no dish suggestion) and sets `ok` or `held`. Only Edge Functions change `check_status`. A held photo is readable by the poster and admins; the poster cannot delete it.
8. **Reports and review:** the Report button on a photo works as for food photos (one report holds it until an admin decides); `content_reports` gains a `cook_photo_id` and the admin review page gets a section for cook photos. Suspending a person hides their cook photos along with their recipes (the read policy needs the poster not suspended).
9. **Deleting:** the poster can delete their own photo (unless held). Photos go with the recipe, the cook or the person's account; files in storage are deleted with them, as for food photos.
10. **Limits:** 20 cook photos a day per person, 3 per cook, and the existing comment limit (30 an hour). A photo needs a cook of the poster's own, on a recipe they may see.
11. **Database functions:** `log_cook(recipe, rating, comment)` does points 2 to 5 in one call and returns the cook id; photos are then uploaded and registered with `add_cook_photo(cook, paths)`; `recipe_cook_photos` is read directly under RLS. The relevant counts function is unchanged.
12. **Privacy and records:** the privacy page and the record of processing get a paragraph and a row: photos of results are visible to anyone who can see the recipe, are checked by Gemini (the photo goes to the Gemini API with no user ID, as for food photos) and are deleted with the recipe or the person.
13. **Built in steps**, each its own PR: (a) this ADR; (b) pure helpers in `src/lib` with tests (today's-cook rule, limits, labels); (c) migration: relax the method check, `recipe_cook_photos` with RLS and policies, bucket and storage policies, `log_cook`, `add_cook_photo`; (d) `check-cook-photo` function and deploy lines, report and review extensions; (e) the button, sheet and "Cooked by" strip; (f) privacy page and record of processing.

## Consequences

- People can say "I cooked this" right away and the counts reflect it; nothing is lost for those who never press it, because detection stays.
- A tap can inflate a count, but only by one per person per recipe per day and only by that person; the average still counts each person's latest rating once.
- Photos of dishes now appear to everyone who can open the recipe, unlike food-map photos. Posting one is the person's choice each time, and reporting works the same way.
- One more bucket and table to protect, with the same checks as food photos; a second Gemini call per photo posted.
- Cook photos are not on the profile page for now (ADR 0021 lists only food photos); adding them later would be its own decision.

## Alternatives considered

- **Reusing food-map photos** (linking them to the recipe): rejected (Chris, 12 Dec); they carry a place and an audience that do not fit a photo for the recipe's readers.
- **A cook per tap, no daily limit:** rejected; easy to inflate and to spam.
- **Tap only logs a cook, rating and comment stay on the check-in card:** rejected; the point is to say it while the dish is in front of you.
- **Pick Everyone or a group for the comment:** left out; the check-in card posts to Everyone, and group comments stay in the comment box.
