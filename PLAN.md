# Noites Ermas — Editor de Fichas · Development Plan

Web app for the **Noites Ermas** campaign (*Grimório do Coração*). It has:
- live-updating character sheets that players edit themselves
- a GM dashboard
- a music and cutscene player that the GM controls and that plays on every player's device

Status: **draft v1 (2026-12-07)**. Decisions not confirmed yet are marked ⚠️ and listed in §9.

---

## 1. Decisions so far

| Topic | Decision |
|---|---|
| Users | 1 GM + a small group of friends, one campaign |
| Accounts | Username + password. Each friend gets an account; there is no public sign-up. |
| Visibility | Players can see and edit **only their own** sheet, and can edit **everything** on it. The GM sees and edits all sheets. |
| Saving | Changes save automatically and sync live. There is no save button. |
| Media | The GM uploads music and video files and controls playback; players' devices follow. |
| Cost | **$0**. Only free tiers. |
| Deadline | None. Built in phases from the ground up. |
| Git | Conventional Commits; remote `github.com/artur-vidal/noites-ermas-editor` |
| `private/` | Holds the rulebook, the cheat sheet and temp files. **Never committed** (it's in `.gitignore`). |
| UI language | Portuguese (pt-BR). Code and docs in English. |
| Visual design | Follow `docs/design/vagalumes-layout` (dark theme, green `#63D426` accent, Barlow Condensed + Inter) |

## 2. What the rulebook adds to the layout

I read the *Livro Base* (Parte III–IV) and the quick guide. The sheet can **calculate** these values instead of having players type them:

| Value | Rule | Note |
|---|---|---|
| PV máx. | `25 + (5 + VIT) × CNv` | VIT includes Persona/equipment bonuses; if max drops below current, current drops too |
| Energia máx. | `VIT + floor(CNv / 2)` | Energy can go negative (Negative-Casting); show the VIT/AGI penalty |
| Iniciativa | `AGI` (roll `1d12 + AGI`) | **not in the layout** |
| Movimento | `AGI + 3` | not in the layout |
| Acerto / Esquiva | `TECd6` / `AGId6` | displayed only, unless we add a dice roller |
| Cargas de Sorte | `SOR` per day | **not in the layout**; the GM's "novo dia" action refills them |
| Pontos de Aspecto | 4 per session + 4 *Aspectos Livres* | **not in the layout** ⚠️ (maybe what "Marcadores" means?) |
| Social Tier | points → Tier 0 (0–4), I (5–14), II (15–29), III (30–54), IV (55–79), V (80+) | **Grau** and **Título** get filled in automatically from **Pts** |
| Título | Fixed title per skill × tier (Preguiçoso → Ciente → …) | Table taken from the book |
| Nível | EXP thresholds from the level table; a Talento every even level; social/combat points per level | Talent slots above the current level are greyed out |
| Persona slots | Depends on class: Carta-Coringa up to **8**, Tocha unlimited, Emergente/Supressor 1, Sombra 1 + its own spell deck | The layout has a fixed 7 slots; I'll make the count depend on class |
| Persona Types | Up to 3 (Emergente: 4): Físico, Fogo, Gelo, Vento, Raio, Nuclear, Psicocinese, Luz, Trevas, Onipotente, Buff, Debuff, Cura, Status, Intel | |
| Resistências | Dropdown: — / Fraco / Resiste / Anula / Reflete / Absorve | Shown with colours/icons |
| PR (Pontos de Recurso) | Money. Start with 5. Work income per block depends on social Tier. | The layout's "RP" is this; the Ocupação blocks can calculate weekly income |
| Status afflictions | Fixed list (Encantado, Pânico, Medo, Fúria, Choque, Envenenado, Derrubado…) | Used by "Buffs e condições" |

**Calculated values are never locked.** Every calculated field has a manual override (shown with a small "editado" mark), so homebrew rules and GM rulings never get blocked.

**Book content in the repo:** formulas and short tables (tier titles, the level table) go in the code. The **full spell list and Persona bestiary** (Partes IX & XI) will **not** go into git. If we build a compendium, a seed script reads them from `private/` straight into the database. ⚠️ Is the GitHub repo public?

## 3. Architecture (free tier)

```
 Browser (players + GM)           Supabase (free plan)
 ┌──────────────────────┐        ┌───────────────────────────────┐
 │ React + Vite + TS SPA│◄──────►│ Auth  (username → fake email) │
 │  • sheet editor      │  WS    │ Postgres + Row Level Security │
 │  • GM dashboard      │◄──────►│ Realtime (DB changes +        │
 │  • media player      │        │   broadcast + presence)       │
 └──────────────────────┘        │ Storage (portraits, audio,    │
   hosted on Cloudflare Pages    │   video)                      │
   (free, unlimited bandwidth)   │ Edge Function: create/reset   │
                                 │   player accounts (GM only)   │
                                 └───────────────────────────────┘
```

- **Frontend:** React 18, Vite, TypeScript, React Router, Zustand for local state, Zod for sheet schema validation, plain CSS with design tokens copied from the layout. Hosted on Cloudflare Pages, deployed automatically on every push to `main`.
- **Backend:** Supabase. This gives us the database, login, realtime and file storage in one free service, so we don't write or host a server.
- **Username login:** Supabase Auth needs an email, so `artur` is stored internally as `artur@noites-ermas.local`. Players only ever type their username. Public sign-up is turned off, and only the GM creates accounts (through an admin screen that calls an Edge Function).
- **Testing:** Vitest for the rules engine (pure functions, where bugs would matter most) and Playwright for a two-browser test that checks real-time sync. GitHub Actions runs typecheck, lint and tests on each push.

### Free-tier limits and how we handle them
| Limit (Supabase free) | Risk | Mitigation |
|---|---|---|
| Project pauses after 7 days with no activity | App is "down" after a break | A GitHub Action pings it every few days (free) |
| 1 GB file storage, 50 MB max per file | Videos | Compress cutscenes (720p H.264, a "how to compress" note for you). If it outgrows this, switch media to Cloudflare R2 (10 GB free, no bandwidth charges) |
| 5 GB/month bandwidth (egress) | Each video is downloaded once per player | Players' browsers cache media; the GM can "preload" a cutscene before playing it |
| 500 MB database | None (sheets are tiny) | — |
| No automatic backups on the free plan | Data loss | Weekly GitHub Action `pg_dump`, kept as a private workflow artifact, plus JSON export per sheet |

## 4. Data model (first draft)

```
profiles        id (= auth user), username, display_name, role ('gm'|'player')
characters      id, owner_id → profiles, data jsonb, version int, updated_at, updated_by
character_log   id, character_id, user_id, path text[], old jsonb, new jsonb, at   (history / undo)
media_assets    id, kind ('music'|'ambience'|'video'|'image'), title, storage_path, duration, tags
playlists       id, name, items (asset ids, order)
playback_state  channel ('music'|'ambience'|'cutscene'), asset_id, status, started_at, position, loop, volume
session_state   current in-game day/period, session number            (optional, phase 6)
```

- **The sheet is one `jsonb` document** with three parts (`ficha`, `informacoes`, `personas[]`) and a Zod schema shared by every screen. This keeps the layout's dozens of fields easy to change while the rules settle down.
- **Saving is field-level, not whole-document.** Every edit calls `patch_character(id, path, value)`, a Postgres function that changes only that one field (`jsonb_set`), increments `version` and writes a `character_log` row. Two people editing *different* fields never overwrite each other. On the *same* field, the last edit wins.
- **Row Level Security:** a player can only select or update their own `characters` row. The GM can access every row. `media_assets` and `playback_state` are read-only for players.

## 5. Real-time behaviour

1. Typing updates the screen immediately. The change is sent about 400 ms after you stop typing, or straight away for buttons and dropdowns.
2. Supabase Realtime sends the change to everyone allowed to see that sheet (the owner and the GM). Clients ignore the echo of their own edits.
3. A **sync indicator** replaces the layout's "Salvar ficha" button and shows "Salvo ✓", "Salvando…" or "Offline – alterações pendentes".
4. While offline, edits are queued in the browser and sent on reconnect, with a warning if the sheet changed in the meantime.
5. **Presence:** the GM sees who is online and which tab each player has open.

## 6. Media sync (music and cutscenes)

- **Shared timeline:** the GM writes `{asset, status:'playing', started_at: <server time>, position}` to `playback_state`. Every client computes where it should be (`now − started_at + position`) and seeks there. Players who join late or refresh start at the right moment, and drift is corrected when it goes over about 0.5 s.
- **Autoplay rule:** browsers block sound until the user clicks once. Players see a full-screen **"Entrar na sessão"** button the first time a page loads.
- **Music:** two channels, *Música* and *Ambiente* (e.g. rain under the music). Controls: play/pause/stop, next track, loop, fade in/out, crossfade. Players can set their own volume or mute, which doesn't affect anyone else.
- **Scenes** (presets): one click sets music + ambience, for example "Combate" or "Velvet Room".
- **Cutscenes:** a full-screen video overlay on every player's screen. Only the GM can pause, seek or close it; players can't skip. Music fades down automatically while a video plays.
- **GM control panel:** a separate page, so it can sit on a second monitor. It has the media library with upload, playlists, scenes, a cutscene queue, and a list of who is connected and ready.

## 7. Screens

| Screen | Who | Content |
|---|---|---|
| Login | everyone | username + password |
| Ficha | player (own) / GM (any) | Layout page 1, plus Iniciativa, Movimento, Cargas de Sorte, Pts. de Aspecto; attributes shown as base + Persona bonus = total |
| Informações | same | Layout page 2. Inventory becomes unlimited rows; PR (money) is added |
| Persona | same | Layout page 3. Slot count depends on class; a "set active" button; spell **Usos** get −/+ buttons |
| GM · Grupo | GM | Live card per player: portrait, PV/Energia/PM bars, active Persona, conditions, resistances. Click to open the full sheet |
| GM · Ações | GM | Give EXP/PR to all or some players, short/long rest, "novo dia" (luck charges), reset spell uses, apply a condition |
| GM · Mídia | GM | Control panel from §6 |
| GM · Jogadores | GM | Create a player, reset password, assign a character, deactivate |
| GM · Histórico | GM | Change log per sheet, with "restaurar valor" |

The layout is designed for 1440 px. Every screen will also work on phones, with columns stacking and tabs becoming a bottom bar.

## 8. Phases

Each phase ends with something your group can actually use. Every step is a Conventional Commit on a feature branch, merged into `main`.

**Phase 0 — Foundation**
- Vite + React + TS app, ESLint/Prettier, Vitest, GitHub Actions CI
- Supabase project, migrations folder (`supabase/migrations`), local dev with the Supabase CLI
- Cloudflare Pages deployment; design tokens and base components (card, input, tabs, slot) taken from the layout
- *Done when:* an empty styled app is online at a public URL.

**Phase 1 — Accounts**
- `profiles` + roles, login screen, username→email mapping, sign-up disabled
- GM "Jogadores" screen + Edge Function to create and reset accounts
- RLS policies plus tests showing that player A cannot read player B's sheet
- *Done when:* you create your friends' accounts and they can log in.

**Phase 2 — Real-time sheet (manual values)**
- Sheet Zod schema + `patch_character` + `character_log`
- Ficha, Informações (4 sub-tabs) and Persona screens, matching the layout, every field editable
- Autosave, live sync, sync indicator, offline queue
- Portrait and Persona art upload (cropped and resized in the browser before upload)
- *Done when:* a player edits on their phone and the GM sees it on the PC within about 1 s.

**Phase 3 — Rules automation**
- `src/rules/` pure functions with Vitest tests: PV/Energia, Tier/Título, level from EXP, talent slots, Persona bonus totals, Persona slots by class, work income
- Override mechanism for every calculated field
- Fixed lists: classes, Arcanas, Types, resistance values, status conditions
- Warnings (never hard blocks) for things like "18 pontos distribuídos?" or "Persona com mais de 3 Tipos"
- *Done when:* changing VIT updates PV máx. everywhere live.

**Phase 4 — GM dashboard**
- Party overview, open/edit any sheet, presence
- Group actions (EXP, PR, rests, novo dia, reset uses, conditions)
- History view with restore; GM-only notes per player
- *Done when:* you can run a session from the dashboard.

**Phase 5 — Music and cutscenes**
- Media library + upload, `playback_state`, sync engine, "Entrar na sessão" gate
- Music + Ambiente channels, fades, scenes, local volume
- Full-screen synced cutscene with GM-only controls, preload, music ducking
- *Done when:* everyone hears the same track and sees the same video at the same time.

**Phase 6 — Polish and extras** (pick by priority)
- JSON export/import, printable/PDF sheet, weekly backup Action
- Compendium of spells/Personas seeded from `private/` (not committed)
- Dice roller (TECd6 hit, AGId6 dodge, risk dice d4/d6, Luck Charges) with a shared log
- Combat tracker (initiative, turns, enemy HP, Death's Door counters)
- Handouts (push an image to everyone), in-game calendar, NPC/Confidant codex

## 9. Open questions (I'm assuming the defaults for now)

Answer whenever you can. None of these block Phase 0–1. The full list is in `docs/QUESTIONS.md`.

1. ⚠️ **Is the GitHub repo public?** This decides whether any book tables can be committed.
2. ⚠️ What are **"Marcadores"** on the Ficha? Pts. de Aspecto, Death's Door counters, or something else?
3. ⚠️ Should the sheet add the fields the book has but the layout lacks (Iniciativa, Movimento, Cargas de Sorte, Pts. de Aspecto / Aspectos Livres, PR)? *Default: yes.*
4. ⚠️ Which classes are allowed in Noites Ermas (Emergente, Carta-Coringa, Sombra, Supressor, Tocha, plus Oceano das Almas content)?
5. ⚠️ Do players mainly use **phone or PC** during sessions? This changes how much effort goes into mobile first.
6. ⚠️ Should players be able to **change their own Nível/EXP**, or only the GM? (You said "everything", so the default is yes, with history visible to the GM.)
7. ⚠️ Is a dice roller (Phase 6) wanted at all, or do you roll physical dice / use Discord?
8. ⚠️ Music: are two channels (Música + Ambiente) enough, or do you also want one-shot sound effects?
9. ⚠️ Do you already have a Supabase / Cloudflare account, or should the plan include signing up step by step?

## 10. Repository layout (target)

```
/                     PLAN.md, README.md, .gitignore (private/ ignored)
docs/                 QUESTIONS.md, design/ (layout mockups), decisions/
src/
  app/                routing, auth guard, layout shell
  features/sheet/     ficha/, informacoes/, persona/, schema.ts, sync.ts
  features/gm/        dashboard, actions, players, history
  features/media/     player, gm-panel, sync-engine.ts
  rules/              formulas.ts, tables.ts, *.test.ts
  ui/                 tokens.css, components
supabase/
  migrations/         SQL (tables, RLS, patch_character)
  functions/          admin-users
private/              rulebook + temp files — NEVER committed
```
