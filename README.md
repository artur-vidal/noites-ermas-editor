# Noites Ermas · Editor de Fichas

Real-time character sheets, a GM dashboard and synced music/cutscenes for the **Noites Ermas** campaign, played with the _Grimório do Coração_ system.

- **Plan:** [PLAN.md](PLAN.md)
- **Setup (accounts, deploy, local dev):** [docs/SETUP.md](docs/SETUP.md)
- **Layout mockups:** [docs/design/vagalumes-layout](docs/design/vagalumes-layout)

## Quick start

```bash
npm install
cp .env.example .env.local   # optional: Supabase URL + publishable key
npm run dev
```

| Command             | What it does                    |
| ------------------- | ------------------------------- |
| `npm run dev`       | Dev server on `localhost:5173`  |
| `npm test`          | Unit tests (Vitest)             |
| `npm run lint`      | ESLint                          |
| `npm run typecheck` | TypeScript                      |
| `npm run build`     | Production build into `dist/`   |
| `npm run format`    | Format everything with Prettier |
| `npm run db:start`  | Start local Supabase (Docker)   |
| `npm run db:test`   | Database access-rule tests      |
| `npm run e2e`       | Two-browser tests (local stack) |

## Conventions

- [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, …).
- Work on a branch, then merge into `main`. Every push to `main` deploys to production.
- **Public repo:** never commit secrets, `.env.local`, rulebook content or anything in `private/`.
