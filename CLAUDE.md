# Claude Instructions for Apicius

## Starting every session

Before writing any code, confirm the working branch with the human. Every change goes on a dedicated branch — never directly on `main`.

1. Ask the human to confirm their current branch (`git status` or the branch indicator in their IDE)
2. If they are on `main`, help them create a new branch before touching any files:
   - Suggest a branch name following the `prefix/short-slug` convention (see Branch names below)
   - Ask them to run: `git checkout -b <branch-name>`
3. If they are already on a feature branch, confirm it is up to date: `git pull origin main`
4. At the end of the session, suggest a commit message and remind the human to open a PR — never push directly

## Using AI assistance (Superpowers)

This project uses the Superpowers skill system for structured planning:

- **Brainstorming and planning** — use Superpowers skills (`superpowers:brainstorming`, `superpowers:writing-plans`) to explore ideas, design solutions, and produce implementation plans before touching code
- **Execution** — always use normal Claude Code directly, never Superpowers execution skills (`superpowers:executing-plans`, `superpowers:subagent-driven-development`)

The workflow is: Superpowers for thinking → Claude Code for doing.

## Repo rules

- **Never run git commands.** The user handles all git operations — checkout, commit, push, and branch creation. Claude never runs git.
- **Never push to main.** All changes go through pull requests.
- **Never run npm commands.** Only the human runs `npm`. After making code changes, prompt the user to run the relevant command and verify the result before proceeding.
- **Test-driven, gradually.** Tests use Vitest and live in `src/tests/` as `<module>.test.js` (e.g. `src/tests/scaling.test.js`). Scope is deliberately narrow for now:
  - **Bug fixes** — write a failing test that reproduces the bug first, then fix the code until it passes
  - **New logic** — pure functions in `src/lib/` get a test written before the implementation; pull logic out of components into `src/lib/` where practical so it can be tested
  - **Not yet** — no React component tests, edge function tests, or database/RLS tests unless the human asks
  - After writing or changing tests, prompt the human to run `npm test` and confirm the result — never assume a test passes
- **No git worktrees.** Work directly on the current branch.

## Running the app

The human runs all npm commands. After code changes, prompt them to run the appropriate command and confirm the result before proceeding.

| Command | When to prompt |
|---|---|
| `npm run dev` | After any UI or logic change — verify in browser at `http://localhost:5173` |
| `npm test` | After writing a test or changing code in `src/lib/` — confirm the new test fails first (TDD), then passes after the change |
| `npm run build` | Before opening a PR — confirm the production build passes |
| `npm install <pkg>` | When a new dependency is needed — tell the human exactly what to run |

## Tech stack

- **React 19** + **Vite** — component framework and build tool
- **Tailwind v4** — utility classes directly in JSX, no config file to edit
- **shadcn/ui** — pre-built components live in `src/components/ui/`, use these rather than building from scratch
- **React Router v7** with `BrowserRouter` — clean URLs (`/recipes`), not hash routing (`/#/recipes`)
- **Supabase** — backend: auth (Google OAuth), Postgres database, file storage, edge functions
- **Vercel** — frontend hosting, deployed via GitHub Actions (not the native Vercel Git integration)

## CI/CD

Ten GitHub Actions workflows, each frontend/migrations/functions area split into its own preview and production file:

- `deploy-frontend-preview.yml` — human PRs to `main`. Runs `vercel build` and deploys to preview. Posts preview URL as a PR comment.
- `deploy-frontend-prod.yml` — pushes to `main`. Runs `vercel build --prod` and deploys to production.
- `deploy-migrations-preview.yml` / `deploy-migrations-prod.yml` — `supabase db push` to the preview / production project when `supabase/migrations/**` changes.
- `deploy-functions-preview.yml` / `deploy-functions-prod.yml` — deploys edge functions to the preview / production project when `supabase/functions/**` changes. Each function is listed by name in these two files: a new function folder must get a `supabase functions deploy <name>` line in both, or it is never deployed.
- `cleanup-migrations-preview.yml` — PRs touching `supabase/migrations/**` closed without merging. Clears that PR's migration history rows on preview so they don't block later PRs. Doesn't undo schema changes — see docs/architecture.md > Preview drift.
- `dependabot-build.yml` — Dependabot PRs only. Build check with no secrets.
- `test.yml` — all PRs to `main`, including Dependabot. Runs `npm test` with no secrets. Required status check on `main`, so a failing test blocks the merge.
- `secret-scan.yml` — all PRs to `main`, pushes to `main`, and manual runs. Scans commits for keys and tokens with gitleaks (read-only, no secrets). Never commit keys; if gitleaks flags one, rotate it at the provider before anything else.

Secrets (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) are stored in GitHub repo settings. Never hardcode them.

## Branch names and commit messages

**Branch names** use a prefix that describes the type of change, followed by a short slug:

| Prefix | Use for |
|---|---|
| `feature/` | New functionality |
| `fix/` | Bug fixes |
| `chore/` | Config, docs, tooling |

Examples: `feature/recipe-upload`, `fix/login-button`, `chore/update-readme`

**Commit messages** use the same prefix as the branch, followed by a short lowercase imperative description:

- `feature: add recipe upload component`
- `fix: login button not responding on mobile`
- `chore: update readme with vercel deployment steps`

Before a PR is opened, suggest a branch name and a commit message that follows these conventions.

## Keeping the docs up to date

The README is a short front page. Keep it that way: detail belongs in `docs/`, not the README.

- **`README.md`** — add a line to "What it does" for a new user-facing feature; update Project Structure only when a top-level folder is added or removed (never list individual files); update "How it fits together" if a new platform is introduced
- **`docs/database.md`** — add or update the table's row when a migration adds or changes a table, column or database function
- **`docs/architecture.md`** — update when CI workflows, deployment, secrets or the security model change
- **`docs/adr/`** — a new ADR for any decision that is expensive to reverse

## Security rules

### Environments

- Local `.env` always points at the **preview** Supabase project — never prod
- Prod credentials exist only in Vercel (Production scope) — never in `.env`, never in code
- `.env` is gitignored and must remain so — `.env.example` contains only empty placeholders, never real keys

### Supabase keys

- The **anon key** (`VITE_SUPABASE_ANON`) is the only Supabase credential the browser ever sees
- The **service role key** bypasses RLS entirely — it must never appear in frontend code, `.env`, or GitHub secrets — it only lives as a Supabase-managed secret inside Edge Functions

### Migrations

- Every `CREATE TABLE` migration must enable RLS and define explicit access policies **in the same file** — no table may exist without RLS
- Deny all by default — no policy means no access — grant only what the feature explicitly requires
- Policies for SELECT, INSERT, UPDATE, and DELETE are defined separately — only add what the feature needs
- Same schema and RLS policies must be applied to both preview and production projects — no relaxed preview mode

### Standard migration pattern

Every new table follows this structure:

```sql
CREATE TABLE public.<table_name> (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can read own <table_name>"
  ON public.<table_name> FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "users can insert own <table_name>"
  ON public.<table_name> FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Only add UPDATE/DELETE policies if the feature explicitly requires them
```

### Prompt injection (ADR 0016)

- Treat every Gemini reply as untrusted input: clean it in code before storing it (`supabase/functions/_shared/recipeOutput.ts`) — known fields only, length limits, no links, markup or invisible characters
- Never use model text as a query pattern (escape it for `like` / `ilike`), and never fetch an address the model names unless it passes a rule like the same-site cover check
- Never render recipe, comment or other user or model text as HTML (no `dangerouslySetInnerHTML`)

### Seed data

- Real email addresses and user data never go in git — this is a public repo
- The only email address allowed anywhere in the repo is the shared contact `apicius_trash@proton.me` (privacy policy, terms, privacy docs). Never add the maintainers' personal email addresses
- Use `supabase/seed.sql` as a template — swap in real values locally when seeding a new environment
