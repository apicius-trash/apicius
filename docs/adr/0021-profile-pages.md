# 0021. Profile pages: a person's contributions, seen through the rules that already exist

- Status: Proposed (Chris decided 12 Dec 2026; David to review)
- Date: 2026-12-12
- Deciders: Chris
- Related: ADR 0008 (shared catalogue, friends), ADR 0011 (groups), ADR 0012 (food map), ADR 0015 (private copies), ADR 0017 (moderation, suspension), ADR 0020 (share links)

## Context

The Social tab lists friends, but there is nowhere to see what a person has added to the app. People want a page like a profile on a social app: who they are and what they have contributed. Everything such a page would show is already readable by other members through row level security (RLS) in some form. A profile only gathers it in one place, so the main risk is a page that shows more than the viewer could already see, or that makes it easier to find or follow a person than before.

## Decision

1. **A page per person**, `/people/<id>`, inside the signed-in app. Names become links to it in the friends list, comments, shares, group member lists and next to food photos.
2. **Any member can open any member's profile** (Chris, 12 Dec), not only friends. A member is anyone signed in who has accepted the terms. There is no public profile and no page for people outside the app.
3. **What the page shows**:
   - the person's name and Google profile picture (as everywhere in the app today) and "Member since" (month and year);
   - **recipes they uploaded**, with a count, as the usual recipe cards. Edited copies (ADR 0015) are not uploads and never listed;
   - **their food photos**, with a count and the places they come from (the cities), as the usual photo tiles;
   - **summary numbers**: recipes, photos, cities;
   - **their recent comments on recipes**: the ones posted for Everyone, newest first, with the recipe they are on. Comments inside a group stay in the group and are not shown here.
4. **No profile settings** (Chris, 12 Dec). A profile follows the visibility rules that already exist. Every list and every count is the number the viewer is already allowed to see, so two viewers can see different counts on the same profile (for example a friend sees photos shared with friends, a stranger does not). Nothing is counted that the viewer cannot open.
5. **How that is enforced**: the page reads recipes, food photos and comments with the viewer's own login, so RLS decides row by row (ready recipes of people who are not suspended, photos that passed the safety check and are shared with the viewer, comments that are not hidden or reported). The counts are counts of those same rows, never a separate total kept by the server. This is why no new view or total table is needed and no new way to read hidden data is created.
6. **Never on a profile**: email address (it stays hidden from the app), shopping lists, staples, Albert Heijn data, cooking history and ratings, friends list, groups, how many times someone looked at a photo, exact photo locations beyond what the photo already shows, or who viewed the profile.
7. **Suspended people have no profile page** (ADR 0017): their content is already hidden, and the page says the person is not available. A small database function `get_profile(person)` returns a person's name, picture and join date, and nothing for a suspended person (admins still get it, so they can review). It is the only change to the database; no new table. Opening a profile does not record that you opened it.
8. **Own profile**: reached from the user menu, showing what the person themselves can see (all their own photos, including "only me").
9. **Moderation**: reports, holds and removals work as today, because the page shows the same recipes, photos and comments that carry the Report button.
10. **Privacy and records**: the privacy page and the record of processing say that any member can see a page gathering a person's contributions and that nothing new is stored.
11. **Built in steps**, each its own PR: (a) this ADR; (b) a pure, tested helper `src/lib/profile.js` (summary numbers, cities, ordering, empty states); (c) `get_profile` migration, the hook, the page and the clickable names; (d) privacy page and record of processing.

## Consequences

- Any member, including someone you are not friends with, can see your recipes, your comments for Everyone and your name and picture in one place. Those were already readable one by one; gathering them makes a person easier to survey. Chris accepted this (12 Dec) and chose no opt-out.
- Photos you share with friends or a group stay invisible to people outside that audience, on your profile as everywhere else. Their counts are also left out for those viewers.
- A person's profile cannot be used to find out whether they are suspended, other than that the page says they are not available.
- Counts differ between viewers by design. A profile shows "what you can see of this person", not totals about them.
- Later features (badges, an uploaded profile picture) build on this page; a custom picture would need the safety check of ADR 0017 first.

## Alternatives considered

- **Only friends can open a profile**: rejected (Chris, 12 Dec); names in comments and shares should lead somewhere.
- **A profile settings page** (hide photos, hide comments, hide the page): rejected (Chris, 12 Dec); the existing visibility choices (photo audience, group comments) already cover it, and settings make the page hard to explain.
- **Server-kept totals** (a stats table or view): rejected; they would count rows the viewer cannot see, and need their own protection.
- **Showing the person's friends or groups**: left out; membership of groups is already visible only to the group, and a friends list would let anyone map who knows whom.
- **Showing cooking history and ratings**: left out (ADR 0014 keeps these as totals per recipe only).
