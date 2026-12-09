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
   - Keep the **Email** provider **enabled**. Username login uses e-mail + password under the hood; turning it off gives "email logins are disabled".
   - Turn **off** "Allow new users to sign up" (general setting, not the Email provider switch). Only the GM creates accounts.
   - Under **Email**, turn **off** "Confirm email". Usernames are mapped to fake `@noites-ermas.local` addresses that can't receive mail.

## 2. Local development

```bash
npm install
cp .env.example .env.local   # then paste the URL + publishable key
npm run dev                  # http://localhost:5173
```

`.env.local` is git-ignored. Other commands: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## 3. Cloudflare Workers (hosting, auto-deploy on every push)

The site is deployed as a **Worker with static assets**. Config lives in `wrangler.jsonc` and is already in the repo.

1. Go to <https://dash.cloudflare.com/sign-up> and create an account.
2. **Workers & Pages → Create → Import a repository**, authorize GitHub, and pick `artur-vidal/noites-ermas-editor`.
3. Build settings:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Production branch: `main`
4. **Settings → Build → Variables and secrets** (these are _build_ variables; the app reads them while it's being built, not at runtime). Add both as **Text**:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your publishable key (`sb_publishable_…`)
5. Deploy, or click **Retry build**. The site will be at `https://noites-ermas.<your-subdomain>.workers.dev`.
   - Every push to `main` updates production.
   - Optional: under **Settings → Build → Branch control**, enable builds for non-production branches to get preview URLs per branch.

The node version comes from `.nvmrc`. SPA routing (`not_found_handling` in `wrangler.jsonc`) and security headers (`public/_headers`) are already set up.

## 4. GitHub repository secrets (keep-alive job)

On GitHub, open the repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret              | Value           |
| ------------------- | --------------- |
| `SUPABASE_URL`      | Project URL     |
| `SUPABASE_ANON_KEY` | publishable key |

The `Keep Supabase awake` workflow then pings the project every 3 days so it doesn't pause.

## 5. Database changes and the admin function (automatic deploy)

Database structure lives in `supabase/migrations/*.sql` and the GM account function in `supabase/functions/admin-users`. The `Supabase` workflow runs the access-rule tests on every change and, on `main`, applies them to the real project. Add these repository secrets (same place as §4):

| Secret                  | Where to get it                                                            |
| ----------------------- | -------------------------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN` | supabase.com → avatar → **Account preferences → Access Tokens → Generate** |
| `SUPABASE_DB_PASSWORD`  | The database password from §1 (reset it under Database Settings if lost)   |
| `SUPABASE_PROJECT_REF`  | `wmlbrznqikqekexajzlk` (the id in the project URL)                         |

Without them, tests still run and the deploy step is skipped.

**Local database (optional, needs Docker Desktop running):** `npm run db:start` starts a full local Supabase, `npm run db:test` runs the access tests, `npm run db:stop` stops it. To point the app at it, temporarily put the local URL and publishable key printed by `db:start` in `.env.local`.

## 6. Game art (element icons)

Icons come from `private/Elements.zip` and are **not** in the repository (it's public). Extract the
zip into `private/Elements/`, then:

```bash
npm run assets:upload              # local Supabase (npm run db:start)
npm run assets:upload -- --remote  # production (the CLI asks for confirmation)
```

They go to the public `game-assets` bucket; the app shows the name as text if an icon is missing.

## 7. Your GM account (once, after the first deploy)

1. Supabase → **Authentication → Users → Add user → Create new user**
   - E-mail: `<your-username>@noites-ermas.local` (e.g. `artur@noites-ermas.local`)
   - Password: your password
   - Check **Auto Confirm User**
2. Supabase → **SQL Editor**, run (with your username):
   ```sql
   update public.profiles set role = 'gm' where username = 'artur';
   ```
3. Log in on the site with the username only (`artur`). The **Jogadores** page appears in the menu; create your friends' accounts there.

Optional: **Authentication → Providers → Email → Minimum password length = 8**, to match the app.

## 8. Backups

**Weekly, automatic.** The `Weekly backup` workflow dumps the production database every Sunday at 06:00 UTC (03:00 in Brasília): the schema plus the data of every table (sheets, edit history, lists, confidants, GM notes, media library, accounts and their password hashes; not sessions or tokens). The dump is **encrypted** before it is stored, because the repository is public, and kept as a workflow artifact for 90 days.

1. Pick a long backup passphrase and keep it in your password manager. **Without it a backup cannot be opened.**
2. Add it as a repository secret (same place as §4): `BACKUP_PASSPHRASE`. The workflow also uses `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD` from §5.
3. Run it once by hand to check it: **Actions → Weekly backup → Run workflow**. A green run leaves an artifact named `noites-ermas-YYYY-MM-DD` with a `.tar.gz.enc` file inside.

**Restore** (into a new Supabase project, e.g. if the old one is lost):

```bash
# 1. Download the artifact from the run page and unzip it, then decrypt:
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in noites-ermas-YYYY-MM-DD.tar.gz.enc   | tar -xzf -          # asks for the passphrase; gives schema.sql and restore.sql
# 2. Link the repo to the new project and create the tables from the migrations:
npx supabase link --project-ref <new-ref>
npx supabase db push --remote
# 3. Load the data (connection string: Supabase → Connect → Session pooler):
psql "<connection string>" -v ON_ERROR_STOP=1 -1 -f restore.sql
```

`schema.sql` is the exact structure at backup time, for reference; the migrations recreate it. Then follow §3 to point the site at the new project. Logins keep working: accounts and password hashes are in the backup.

**By hand, any time.** GM → **Backup → Baixar backup completo (JSON)** downloads every sheet, the lists, confidants, GM notes and the media list. On any sheet, **Exportar ficha (JSON)** saves just that sheet, and the GM can bring a sheet back with **Importar ficha (JSON)**, using either file. An import is recorded in the sheet's history, so it can be undone there.

Media files and sheet images are not in either backup: keep the originals.

## 9. What is public and what is secret

| Value                                               | Where it may live                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project URL, publishable/anon key                   | `.env.local`, Cloudflare build variables, GitHub secrets. It also ends up in the browser bundle, which is fine because Row Level Security protects the data. |
| `service_role` / secret key                         | **Only** Supabase Edge Function env vars, which Supabase sets automatically. Never in git, `.env*`, Cloudflare or chat.                                      |
| Database password, access tokens, backup passphrase | Password manager + GitHub secrets only                                                                                                                       |
| Player passwords                                    | Only Supabase Auth (stored hashed). Nobody can read them, not even the GM.                                                                                   |
| Rulebook PDFs, compendium data                      | `private/` (git-ignored)                                                                                                                                     |

CI runs **gitleaks** on every push and fails the build if something that looks like a secret is committed. If that ever happens, **rotate the key in Supabase first**, then clean the history.
