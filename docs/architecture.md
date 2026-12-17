# Architecture

How Apicius is built, deployed and secured. Back to the [README](../README.md).

## Where things live

The app uses three platforms, each with a different job:

| Platform | Job | What lives here |
|---|---|---|
| **GitHub** | Source control and CI/CD | The code, git history, pull requests, and GitHub Actions workflows that trigger deploys |
| **Vercel** | Frontend hosting | The compiled app that users visit. Every PR gets a preview URL. Merging to `main` updates the live site. It also runs the few functions in `api/` that give recipe and menu links their chat preview (ADR 0032): they read only the public Edge Functions and hold no secrets. |
| **Supabase (prod)** | Production backend | Real user accounts, real data. Connected only to production Vercel deploys. Region: West EU (Ireland). |
| **Supabase (preview)** | Preview backend | Isolated environment for PR previews and local dev. No real data — safe to wipe. Region: West EU (Ireland). |

GitHub is where you *build* the app, Vercel is where users *visit* the app, and Supabase is where the app *stores its data*.

These platforms are independent — GitHub Actions is the glue that connects them: it calls the Vercel CLI to deploy the frontend, and the Supabase CLI to deploy edge functions and run database migrations.

---

The app itself is split into four layers. Each layer has one job and can be updated independently.

```
┌─────────────────────────────────────────┐
│              Presentation               │  What the user sees and interacts with
├─────────────────────────────────────────┤
│               Routing                   │  Which page to show
├─────────────────────────────────────────┤
│           Build & Deployment            │  How code gets built and shipped
├─────────────────────────────────────────┤
│           Backend & Data                │  Where data lives
└─────────────────────────────────────────┘
```

---

## Presentation Layer

| Technology | Responsible for |
|---|---|
| **React** | Structure, logic, state |
| **Tailwind CSS** | Visual styling — utility classes applied directly in JSX. Colours come from CSS variables in `src/index.css`: the Espresso & saffron design, light mode (default) in `:root` and dark mode in `.dark`, switched with the Light/Dark button in the header (or in Settings). Use the semantic classes, not fixed colours like `text-green-500`, so both modes work: `primary` (saffron) is a fill for actions such as Upload and Link, always with `primary-foreground` text on it; where saffron is the text colour (links, icons) use `text-primary-text`, which is darkened in light mode; `secondary` (sage) for chosen or good states such as recipes in this week's list, ingredient filter chips and "Linked"; `badge` (sage) for counts; `header` / `header-foreground` / `header-title` for the app bar |
| **shadcn/ui** | Pre-built components (`src/components/ui/`) — Button, Card, Input, Sheet, and more |
| **lucide-react** | Icons |
| **Fontsource** | Fonts bundled with the app (no Google Fonts requests): Inter for text (`font-sans`), Bricolage Grotesque for headings (`font-display`, applied to h1–h3) — imported in `src/main.jsx` |

---

## Routing Layer

**React Router v7** handles navigation between pages entirely in the browser — no page reloads. Uses `BrowserRouter` mode (`/recipes`) because Vercel redirects unknown paths to `index.html`, allowing clean URLs.

---

## Build & Deployment Layer

| Technology | Role |
|---|---|
| **npm** | Package manager. Installs and manages all third-party libraries. |
| **Vite** | Build tool and local dev server. Compiles JSX and serves the app locally. `npm run build` compiles everything into `dist/` for deployment. |
| **GitHub Actions** | CI/CD pipeline. Ten workflows cover frontend, database migration, and edge function deploys (each split into preview/production), preview migration cleanup, dependency bump checks, unit tests on every PR, and secret scanning. |
| **Vercel CLI** | The tool GitHub Actions uses to build and deploy to Vercel. All output is logged in GitHub Actions — no Vercel dashboard needed to debug failures. |
| **Vercel** | Frontend hosting. Supports private repositories, provides a preview URL for every PR, and serves clean `/recipes` style URLs. |
| **Dependabot** | Automated dependency updates. Once a month, opens one grouped PR each for npm and GitHub Actions minor/patch bumps. Every major bump gets its own PR so breaking changes stand out. Security fixes arrive immediately, outside this schedule (requires **Dependabot security updates** enabled in repo settings). |

### GitHub Actions workflows

| Workflow | Triggers on | What it does |
|---|---|---|
| `deploy-frontend-preview.yml` | Human PRs to `main` | Vercel preview build and deploy. Preview URL posted as PR comment. |
| `deploy-frontend-prod.yml` | Pushes to `main` | Vercel production build and deploy. |
| `dependabot-build.yml` | Dependabot PRs only | Build check with no secrets. Confirms the bump doesn't break the build. |
| `test.yml` | All PRs to `main`, including Dependabot | Runs `npm test` (Vitest) with no secrets. A required status check on `main`, so a failing test blocks the merge. |
| `secret-scan.yml` | All PRs to `main`, pushes to `main`, and manual runs | Scans commits for API keys and tokens with gitleaks (read-only, no secrets). A manual run (Actions → Secret Scan → Run workflow) scans the whole history. |
| `deploy-migrations-preview.yml` | PRs touching `supabase/migrations/**` | `supabase db push` to the preview Supabase project. |
| `deploy-migrations-prod.yml` | Pushes to `main` touching `supabase/migrations/**` | `supabase db push` to the production Supabase project. |
| `cleanup-migrations-preview.yml` | PRs touching `supabase/migrations/**` closed **without** merging | Removes that PR's migrations from the preview project's history table so they don't block later PRs. See [Preview drift](#preview-drift). |
| `deploy-functions-preview.yml` | PRs touching `supabase/functions/**` | Deploys edge functions to the preview Supabase project. |
| `deploy-functions-prod.yml` | Pushes to `main` touching `supabase/functions/**` | Deploys edge functions to the production Supabase project. |

> **Migration CI:** `deploy-migrations-preview.yml` / `deploy-migrations-prod.yml` track applied migrations by filename and never re-run the same file twice. Any migrations applied manually before CI was set up must be registered in the tracking table via the Supabase dashboard SQL editor. After that, CI owns migrations — do not apply migration files manually.

> **Supabase CLI version:** the Supabase workflows install the newest **2.x** CLI on every run, so minor and patch releases are picked up automatically. A 3.0 is never picked up until someone changes `supabase@2` in the workflows.

### Preview drift

There is one shared preview database, and PRs push their migrations to it **before** they merge. So preview can end up holding changes that never reach production.

The failure that matters: `supabase db push` refuses to run if the database has a migration in its history that the branch doesn't have. One abandoned PR's migration therefore blocks the migrations of **every later PR**, with the error *"Remote migration versions not found in local migrations directory."*

`cleanup-migrations-preview.yml` handles the common case. When a PR that added migration files is closed without merging, it marks those versions as reverted on preview (`supabase migration repair --status reverted`), which removes the blocking history rows.

**What it does not do:**

- **Undo schema changes.** Columns, tables and policies the abandoned migration created stay in preview as unused leftovers. They don't block anything. A later migration that creates something with the **same name** will fail on preview until the leftover is dropped by hand.
- **Catch renamed or deleted migrations inside an open PR.** It only sees the PR's final files. If a migration was pushed to preview and then renamed or removed before the PR closed, the old version stays on preview. **Rule: once a migration has run on preview, never rename or edit it — add a new migration instead.**
- **Let two PRs with migrations coexist.** While one open PR's migration is on preview, other PRs' `db push` is blocked until it merges or closes.
- **Clean up edge functions.** PRs also deploy their edge functions to preview, and nothing redeploys `main`'s version when a PR is abandoned.

For manual recovery, see [CONTRIBUTING.md → Recovery: preview migrations blocked](../CONTRIBUTING.md#recovery-preview-migrations-blocked).

The standard fix for all of this is a throwaway database per PR (Supabase Branching, Pro plan). This workaround is fine while there's roughly one migration PR open at a time.

---

## Backend & Data Layer

| Technology | Role |
|---|---|
| **Supabase Auth** | User authentication. Google OAuth, or a one-time code sent by email ([ADR 0023](adr/0023-email-sign-in.md)), with the invite-only allowlist enforced at the database level for both. Email settings are in the Supabase dashboard: see "Supabase Auth email settings" below. Sessions managed by the Supabase JS client and stored in localStorage. |
| **Supabase Database** | Postgres database hosted by Supabase. Stores recipes, ingredients, and shopping lists. Schema defined in `supabase/migrations/` and deployed automatically by CI. Row Level Security enabled on all tables. |
| **Supabase Storage** | File storage for uploaded recipe PDFs and, in the private `food-photos` bucket (JPEG only, 2 MB a file), food map photos: uploaded and deleted only in the owner's folder, read by whoever may read the photo's row. |
| **Supabase Edge Functions** | Serverless functions running on Deno. Three functions handle the parsing pipeline: `parse-recipe` sends uploaded PDFs to Gemini and writes results to the database; `retry-parse` resets failed recipes for re-processing; `cleanup-recipes` runs hourly to remove stale records. |
| **Gemini 3.5 Flash-Lite** | Google AI model used inside `parse-recipe` (switched from Gemini 2.5 Flash, which Google no longer serves to newly created API projects) to extract recipe name, ingredients, steps, and metadata from uploaded PDFs. The PDF is sent as a base64-encoded inline attachment. Handles dual-quantity HelloFresh ingredient formats (e.g. "4 oz \| 8 oz") by always extracting the first/base quantity and setting `servings` from the corresponding column header. The source PDF can be in any language — Gemini translates every extracted field into English as part of parsing (except `source_name`, kept as written), so recipe name, ingredients, and steps always end up stored and displayed in English regardless of the original language. Count-only kit items get a shoppable unit ("Cannellini Beans 1" → 1 can; stock concentrate → stock cube; sauces → jar), and steps are rewritten concisely in the model's own words, prioritising cut size, heat level, cooking time and what "done" looks like, without merging or splitting steps (step photos are matched by position). Changes to these rules only apply to recipes parsed afterwards; use admin re-parse for existing ones. Gemini's reply is treated as untrusted input ([ADR 0016](adr/0016-prompt-injection.md)): a system instruction tells it to ignore instructions inside the document, and only the reply cleaned by `_shared/recipeOutput.ts` is stored. |

---

## Security

**This is a public GitHub repository.** Every PR generates a Vercel preview URL that is publicly accessible. The security model is designed around this constraint.

### Two Supabase projects — preview isolation

| Environment | Supabase project | Connected to |
|---|---|---|
| Production | `apicius` (formerly `hello-fresh-trash`) | Vercel Production deploys only (`main` branch) |
| Preview | `apicius-preview` (formerly `hello-fresh-trash-preview`) | Vercel Preview deploys (PRs, at `apicius-trash-*.vercel.app`) and local dev |

Vercel scopes `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON` separately per environment — same variable names, different values injected at build time. If a preview URL is shared or indexed publicly, it connects to the preview Supabase project which holds no real user data.

Local development always points at the preview project via `.env`. Production credentials exist only in Vercel and are never in code or `.env`.

### Deny-by-default database access

Row Level Security (RLS) is enabled on every table the moment it is created. With no policy, access is denied to everyone — including authenticated users. Policies only open access for the operations a feature explicitly needs.

RLS works per row, so where a row's columns matter, column privileges narrow it further. `profiles` (20261121000003) and `recipes` (20261206000001) grant signed-in users only the columns the app needs. A new recipe can only be inserted as `pending`, with the uploader's own storage paths (`recipes/`, `covers/`, `pages/<uid>/…`); `recipe_step_images` rows must point into `steps/<uid>/`. The storage delete policy trusts these paths, so they must never point at someone else's files.

Uploads are checked before anyone else sees them ([ADR 0017](adr/0017-moderating-uploads.md), migration 20261207000001). Other people can read only `ready` recipes; a recipe at any other status is readable only by its uploader and admins, and its ingredients, step images, swaps and comments follow it. Files of a `flagged` or `held` recipe in `recipe-pdfs` are readable by admins only (`private.recipe_file_under_review`), and the uploader can't delete the recipe or its files until an admin has decided, so nothing disappears before review.

The email allowlist is enforced at two layers:
1. **Database trigger** — a `BEFORE INSERT` trigger on `auth.users` rejects the signup entirely if the email is not in `allowed_emails`. No account is created.
2. **Client-side check** — `AuthContext` signs out any authenticated session where the email is not on the list.

The Supabase anon key is the only credential the browser ever sees. The service role key (which bypasses RLS) exists only as a Supabase-managed secret inside Edge Functions and never touches the frontend.

### Keeping secrets out of the repo

- **Push protection** (GitHub repo Settings → Code security) blocks a push that contains a recognised API key or token, before it reaches GitHub.
- **`secret-scan.yml`** runs gitleaks on every PR and on `main` as a second line of defence, including generic-looking keys GitHub's list may miss.
- If a key is ever pushed, **rotate it at the provider first** (create a new key, delete the old one); removing the commit is not enough, because a public repo may already have been copied.

### Edge Function secrets for the AH link

Set per Supabase project with `npx supabase secrets set NAME=value --project-ref <ref>` (never in GitHub secrets, `.env` or code):

| Secret | Preview | Production |
|---|---|---|
| `RETAILER_TOKEN_KEY_V1` | Its own random key (`openssl rand -base64 32`) | A **different** random key. Backup copy in the shared password manager — losing it means every household re-links AH |
| `APP_ENVIRONMENT` | Not set (preview uses the fake AH adapter) | `production` |
| `RETAILER_AH_MODE` | Not set (fake AH). `real` only during a short test window; unlink and unset straight after ([ADR 0004](adr/0004-retailer-adapter.md) has the guardrails) | Not needed (production always uses the real AH) |
| `RETAILER_AH_ENABLED` | `true` during a real-AH test window; otherwise not needed | `true` lets the app call AH; anything else is the kill switch |

Rotation: add `RETAILER_TOKEN_KEY_V2`, re-wrap the data keys, then remove V1 ([ADR 0003](adr/0003-retailer-token-handling.md)).

### Edge Function secrets for emails

Two functions send email through Resend and share the same three secrets: `notify-report` emails the admins when something is reported ([ADR 0017](adr/0017-moderating-uploads.md), step f part 3), and `send-invite-email` emails an address when a member invites it (one email per invite, with the inviter's name, a login link, the terms and privacy links and a list of features). Set per project like the secrets above; without all three they send nothing:

| Secret | Value |
|---|---|
| `RESEND_API_KEY` | A Resend API key with sending access only. A separate key for preview and production |
| `REPORT_EMAIL_FROM` | The sender, for example `Apicius <reports@your-domain>` (a domain verified in Resend) |
| `APP_URL` | The site's address for that project (preview URL or the production domain), no trailing slash needed |

### Supabase Auth email settings (sign-in codes)

Sign-in with an emailed code ([ADR 0023](adr/0023-email-sign-in.md)) is configured in each Supabase project's dashboard, not in the repo. Do it on **preview first**, test it, then repeat on **production**. Nothing here goes in `.env`, code or GitHub secrets.

1. **Authentication → Sign In / Providers → Email:** turn **Enable email provider** on (if it is off, code requests fail with `422 Email logins are disabled`) and keep **Enable magic links and email OTP** on. There is no "Confirm email" step: typing the code proves the address. At the top of the same page, in **User Signups**, keep "Allow new users to sign up" **on**: an invited person's first sign-in creates their account, and the `enforce_email_allowlist` trigger refuses anyone who is not invited.
2. **Email panel, if the fields are there:** Email OTP length **6**, Email OTP expiration **600** seconds. Some dashboards do not show them; the defaults (6 digits, 1 hour) work, and the login page and email say "10 minutes" regardless. Leave the Google provider on.
3. **Authentication → Emails → SMTP Settings** (a tab): turn on custom SMTP so the codes go through Resend (the built-in sender allows only a few emails an hour). Host `smtp.resend.com`, port `465`, username `resend`, password a Resend API key with sending access only (a separate key for each project, not the one used by the Edge Functions), sender address on the **same domain the key is allowed for**, `mail.aps75.com` (for example `apicius@mail.aps75.com`; an address on `aps75.com` is refused with "This API key is not authorized to send emails from aps75.com", and the address needs no mailbox). The key lives only in this dashboard field. Without custom SMTP, Supabase only delivers to your project team and the Templates tab cannot be edited.
4. **Authentication → Emails → Templates → Magic Link:** subject "Your Apicius sign-in code", body with the code and no link: `Your Apicius sign-in code is {{ .Token }}. It is valid for 10 minutes. If you did not ask for it, you can ignore this email.` Do not use `{{ .ConfirmationURL }}`: mail scanners open links and use them up.
5. **Authentication → Rate Limits:** with custom SMTP the email limit starts low (30 an hour); raise it only as far as the invited group needs.

Check on preview: (1) an invited address gets a code and signs in; (2) a made-up address sees the same "If that address is invited…" message and no email arrives; (3) the same address signing in with Google lands in the **same account** (same recipes), not a second one; (4) a suspended person cannot sign in by code ("This account is suspended"). If (3) fails, stop and tell David: it needs a decision (ADR 0023 point 4). If a code does not arrive, look at Logs → Auth Logs in that project: the `POST /otp` line says why (the login page shows the same neutral message for most failures, on purpose). Before relying on codes in production, repeat steps 1 to 5 there and run check (1).

### Data location

Both Supabase projects (production and preview) run in **West EU (Ireland)**, so the database, storage and Edge Functions stay in the EU. Vercel and Gemini are processors outside Supabase — see [record-of-processing.md](privacy/record-of-processing.md).
