# Setup guide (accounts, deploy, local dev)

Everything here is on free plans. No credit card is needed.

> **This repository is public.** Read §5 before pasting any key anywhere.

## 1. Supabase (database, logins, live updates, files)

1. Go to <https://supabase.com> → **Start your project** → **Continue with GitHub**.
2. **New project**:
   - Name: `noites-ermas`
   - Database password: click **Generate**, then save it in a password manager. **Never put it in the repo or in chat.**
   - Region: **South America (São Paulo)**
   - Plan: Free
3. When the project is ready, go to **Project Settings → API Keys** (or **Data API**) and copy:
   - **Project URL**: `https://xxxx.supabase.co`
   - **Publishable / anon key**: `sb_publishable_…` or a long `eyJ…` anon key

   Both are **public** values and are safe in the browser.
   **Do not copy the `secret` / `service_role` key anywhere in this project.**

4. **Authentication → Sign In / Providers**:
   - Turn **off** "Allow new users to sign up". Only the GM creates accounts.
   - Under **Email**, turn **off** "Confirm email". Usernames are mapped to fake `@noites-ermas.local` addresses that can't receive mail.

## 2. Local development

```bash
npm install
cp .env.example .env.local   # then paste the URL + publishable/anon key
npm run dev                  # http://localhost:5173
```

`.env.local` is git-ignored. Other commands: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## 3. Cloudflare Pages (hosting, auto-deploy on every push)

1. Go to <https://dash.cloudflare.com/sign-up> and create an account.
2. **Workers & Pages → Create → Pages → Connect to Git**, authorize GitHub, and pick `artur-vidal/noites-ermas-editor`.
3. Build settings:
   - Framework preset: **None** (or Vite)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Production branch: `main`
4. **Environment variables** (for both Production and Preview):
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your publishable/anon key
5. Click **Save and Deploy**. The site will be at `https://<name>.pages.dev`.
   - Every push to `main` updates production.
   - Every other branch gets its own preview URL, so features can be tested before merging.

The node version comes from `.nvmrc`. SPA routing (`public/_redirects`) and security headers (`public/_headers`) are already in the repo.

## 4. GitHub repository secrets (keep-alive job)

On GitHub, open the repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret              | Value                |
| ------------------- | -------------------- |
| `SUPABASE_URL`      | Project URL          |
| `SUPABASE_ANON_KEY` | publishable/anon key |

The `Keep Supabase awake` workflow then pings the project every 3 days so it doesn't pause.

_(Phase 1 adds `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF` so database migrations deploy automatically. These are GitHub **secrets**, never files.)_

## 5. What is public and what is secret

| Value                             | Where it may live                                                                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project URL, publishable/anon key | `.env.local`, Cloudflare env vars, GitHub secrets. It also ends up in the browser bundle, which is fine because Row Level Security protects the data. |
| `service_role` / secret key       | **Only** Supabase Edge Function env vars, which Supabase sets automatically. Never in git, `.env*`, Cloudflare or chat.                               |
| Database password, access tokens  | Password manager + GitHub secrets only                                                                                                                |
| Player passwords                  | Only Supabase Auth (stored hashed). Nobody can read them, not even the GM.                                                                            |
| Rulebook PDFs, compendium data    | `private/` (git-ignored)                                                                                                                              |

CI runs **gitleaks** on every push and fails the build if something that looks like a secret is committed. If that ever happens, **rotate the key in Supabase first**, then clean the history.
