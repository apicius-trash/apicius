# 0023. Sign in with an emailed code, for people without a Google account

- Status: Proposed (Chris decided 13 Dec 2026; David to review)
- Date: 2026-12-13
- Deciders: Chris
- Related: ADR 0008 (social tab and invites), ADR 0017 (moderation, suspensions)

## Context

The login page has one button, "Sign in with Google" (`signInWithOAuth`). Access is invite-only: a database trigger on `auth.users` (`enforce_email_allowlist`) refuses to create an account unless the email is in `allowed_emails` or has a valid invite, and `AuthContext` checks the same list after sign-in. That means an invited person with an Outlook, iCloud, Yahoo or other non-Google address cannot get in unless they make a Google account for it.

## Decision

1. **A second way to sign in: a one-time code sent by email** (Supabase `signInWithOtp` with `shouldCreateUser: true`, then `verifyOtp` with type `email`). No passwords are stored or reset by us. The Google button stays as it is.
2. **Still invite-only, same rules.** Nothing changes in the allowlist: the existing trigger runs when a first-time person's account is created, so an uninvited address cannot get an account by this route either. Returning people are already in `auth.users`.
3. **Code, not link.** The email carries a 6-digit code (valid 10 minutes) that the person types on the login page, and no sign-in link. Mail scanners often open links and use them up, and a code also works when the email is read on another device. The login page shows a code box after the email is sent.
4. **One person, one account.** Signing in with Google and with an emailed code for the same address must give the same account (Supabase links identities with the same verified email). This is checked on preview before release; if it does not hold, the work stops and comes back for a decision.
5. **No way to learn who is invited.** The app always answers the same after the email is typed: "If that address is invited, we sent a code." It shows this whether the address was accepted, refused by the allowlist or rate limited, so the login page cannot be used to probe the list.
6. **Suspended people stay out** (ADR 0017). A banned account cannot finish `verifyOtp`; the page shows the same "This account is suspended. Contact an admin." as with Google. `AuthContext` keeps its post-sign-in allowlist check for both ways.
7. **Sending the email.** Supabase's built-in sender is limited to a few emails an hour, so sign-in codes go out through Resend (custom SMTP in the Supabase Auth settings, same domain and sender address as the other app emails). Settings on preview and on production: Email provider on, "Confirm email" on, OTP length 6, OTP expiry 600 seconds, email template with the code only. The email says it was requested at the login page of Apicius and can be ignored otherwise. These are dashboard settings, listed step by step in the README; no keys go in the repo.
8. **Limits.** Supabase allows one code per address per 60 seconds, which the page respects (a "Send a new code" button that waits). Five wrong codes in a row make the page ask for a new one. Hourly limits on Auth emails are raised only as far as the invited group needs.
9. **Invite email** (`_shared/inviteEmail.ts`) says "sign in with Google, or with the same email address and a code".
10. **Privacy and records:** the privacy page and the record of processing get a paragraph and a row: the address is used to send the code and to recognise the person, the code email goes through Resend, nothing else is added. No change to TERMS_VERSION (no new use of data).
11. **Built in steps**, each its own PR: (a) this ADR; (b) pure helpers in `src/lib` with tests (email check, neutral message, error mapping, resend wait, wrong-code count); (c) login page (email box, code box) and `AuthContext` changes; (d) Supabase settings and the Resend template on preview, tested for linking, banned and uninvited addresses; (e) privacy page, record of processing, invite email text, README; (f) the same settings on production.

## Consequences

- Invited people with any email address can join, with no new passwords to protect or reset.
- The login page can no longer say "not on the list" for a fresh address; an uninvited person just never receives a code. People who mistype their address wait for an email that does not come.
- Sign-in now depends on an email arriving (spam folders, delays). Google sign-in remains as the alternative.
- A second sender of email (the codes) goes through Resend, within its normal limits.
- Account linking by email relies on Supabase's behaviour and must be re-checked after Supabase changes; a mismatch would create two accounts for one person.

## Alternatives considered

- **Email and password:** rejected; password storage, reset, strength rules and attacks on them are all new work and risk.
- **Sign-in link in the email:** rejected for now; scanners use up links, and a link opens on the device that reads the mail.
- **Apple or Microsoft buttons:** left out for now; each needs a developer account and keys (Apple costs money), and the code covers every address. They could be added later.
- **Open signup:** rejected (Chris, 13 Dec); it would change the privacy and moderation picture and needs its own decision.
