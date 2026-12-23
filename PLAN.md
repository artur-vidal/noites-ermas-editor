# Noites Ermas — Editor de Fichas · Development Plan

Web app for the **Noites Ermas** campaign (_Grimório do Coração_). It has:

- live-updating character sheets that players edit themselves
- a GM dashboard
- a music and cutscene player that the GM controls and that plays on every player's device

Status: **v3 (2026-12-08)**. Phases 0–5 are done and deployed; Phase 6 is next. Decisions not confirmed yet are marked ⚠️ and listed in §9.

---

## 1. Decisions so far

| Topic         | Decision                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Users         | 1 GM + a small group of friends, one campaign                                                                           |
| Accounts      | Username + password. Each friend gets an account; there is no public sign-up.                                           |
| Visibility    | Players can see and edit **only their own** sheet, and can edit **everything** on it. The GM sees and edits all sheets. |
| Saving        | Changes save automatically and sync live. There is no save button.                                                      |
| Media         | The GM uploads music and video files and controls playback; players' devices follow.                                    |
| Cost          | **$0**. Only free tiers.                                                                                                |
| Deadline      | None. Built in phases from the ground up.                                                                               |
| Git           | Conventional Commits; remote `github.com/artur-vidal/noites-ermas-editor`                                               |
| `private/`    | Holds the rulebook, the cheat sheet and temp files. **Never committed** (it's in `.gitignore`).                         |
| UI language   | Portuguese (pt-BR). Code and docs in English.                                                                           |
| Visual design | Follow `docs/design/vagalumes-layout` (dark theme, green `#63D426` accent, Barlow Condensed + Inter)                    |
| Repo          | **Public.** No secrets, no rulebook text and no compendium data in git. CI runs gitleaks on every push.                 |
| Deployment    | Deployable from day one: Cloudflare Workers builds every push (`main` → production, other branches → preview URLs)      |
| Devices       | Mostly PCs. Desktop first; phones only need to not break.                                                               |
| Classes       | All five from the book: Emergente, Carta-Coringa, Sombra, Supressor, Tocha                                              |

## 2. What the rulebook adds to the layout

I read the _Livro Base_ (Parte III–IV) and the quick guide. The sheet can **calculate** these values instead of having players type them:

| Value                  | Rule                                                                                                                                      | Note                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| PV máx.                | `25 + (5 + VIT) × CNv`                                                                                                                    | VIT includes Persona/equipment bonuses; if max drops below current, current drops too |
| Energia máx.           | `VIT + floor(CNv / 2)`                                                                                                                    | Energy can go negative (Negative-Casting); show the VIT/AGI penalty                   |
| Iniciativa             | `AGI` (roll `1d12 + AGI`)                                                                                                                 | **not in the layout**                                                                 |
| Movimento              | `AGI + 3`                                                                                                                                 | not in the layout                                                                     |
| Acerto / Esquiva       | `TECd6` / `AGId6`                                                                                                                         | displayed only, unless we add a dice roller                                           |
| Cargas de Sorte        | `SOR` per day                                                                                                                             | **not in the layout**; the GM's "novo dia" action refills them                        |
| Pontos de Aspecto      | 4 per session + 4 _Aspectos Livres_                                                                                                       | **not in the layout**; will be added                                                  |
| Social Tier            | points → Tier 0 (0–4), I (5–14), II (15–29), III (30–54), IV (55–79), V (80+)                                                             | **Grau** and **Título** get filled in automatically from **Pts**                      |
| Título                 | Fixed title per skill × tier (Preguiçoso → Ciente → …)                                                                                    | Table taken from the book                                                             |
| Nível                  | EXP thresholds from the level table; a Talento every even level; social/combat points per level                                           | Talent slots above the current level are greyed out                                   |
| Persona slots          | Depends on class: Carta-Coringa up to **8**, Tocha unlimited, Emergente/Supressor 1, Sombra 1 + its own spell deck                        | The layout has a fixed 7 slots; I'll make the count depend on class                   |
| Persona Types          | Up to 3 (Emergente: 4): Físico, Fogo, Gelo, Vento, Raio, Nuclear, Psicocinese, Luz, Trevas, Onipotente, Buff, Debuff, Cura, Status, Intel |                                                                                       |
| Resistências           | Dropdown: — / Fraco / Resiste / Anula / Reflete / Absorve                                                                                 | Shown with colours/icons                                                              |
| PR (Pontos de Recurso) | Money. Start with 5. Work income per block depends on social Tier.                                                                        | The layout's "RP" is this; the Ocupação blocks can calculate weekly income            |
| Marcadores             | Portas da Morte counters: 3 when PV reaches 0; lose one on a failed `1d12 > VIT` test or when attacked                                    | Shown as 3 marks next to PV only while PV ≤ 0. The GM dashboard highlights it         |
| Status afflictions     | Fixed list (Encantado, Pânico, Medo, Fúria, Choque, Envenenado, Derrubado…)                                                               | Used by "Buffs e condições"                                                           |

**Calculated values are never locked.** Every calculated field has a manual override (shown with a small "editado" mark), so homebrew rules and GM rulings never get blocked.

**Book content in the repo:** formulas and short tables (tier titles, the level table) go in the code. The **full spell list and Persona bestiary** (Partes IX & XI) will **not** go into git. The repo is **public**, so if we build a compendium, a seed script will read the data from `private/` straight into the database, and the data never touches git. Formulas only state rules (they don't copy the book's text), so they can stay in the code.

## 3. Architecture (free tier)

```
 Browser (players + GM)           Supabase (free plan)
 ┌──────────────────────┐        ┌───────────────────────────────┐
 │ React + Vite + TS SPA│◄──────►│ Auth  (username → fake email) │
 │  • sheet editor      │  WS    │ Postgres + Row Level Security │
 │  • GM dashboard      │◄──────►│ Realtime (DB changes +        │
 │  • media player      │        │   broadcast + presence)       │
 └──────────────────────┘        │ Storage (portraits, audio,    │
   hosted on Cloudflare Workers    │   video)                      │
   (free, unlimited bandwidth)   │ Edge Function: create/reset   │
                                 │   player accounts (GM only)   │
                                 └───────────────────────────────┘
```

- **Frontend:** React 18, Vite, TypeScript, React Router, Zustand for local state, Zod for sheet schema validation, plain CSS with design tokens copied from the layout. Hosted on Cloudflare Workers (static assets), deployed automatically on every push to `main`.
- **Backend:** Supabase. This gives us the database, login, realtime and file storage in one free service, so we don't write or host a server.
- **Username login:** Supabase Auth needs an email, so `artur` is stored internally as `artur@noites-ermas.local`. Players only ever type their username. Public sign-up is turned off, and only the GM creates accounts (through an admin screen that calls an Edge Function).
- **Testing:** Vitest for the rules engine (pure functions, where bugs would matter most) and Playwright for a two-browser test that checks real-time sync. GitHub Actions runs typecheck, lint and tests on each push.

### Free-tier limits and how we handle them

| Limit (Supabase free)                        | Risk                                     | Mitigation                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project pauses after 7 days with no activity | App is "down" after a break              | A GitHub Action pings it every few days (free)                                                                                                           |
| 1 GB file storage, 50 MB max per file        | Videos                                   | Compress cutscenes (720p H.264, a "how to compress" note for you). If it outgrows this, switch media to Cloudflare R2 (10 GB free, no bandwidth charges) |
| 5 GB/month bandwidth (egress)                | Each video is downloaded once per player | Players' browsers cache media; the GM can "preload" a cutscene before playing it                                                                         |
| 500 MB database                              | None (sheets are tiny)                   | —                                                                                                                                                        |
| No automatic backups on the free plan        | Data loss                                | Weekly GitHub Action `pg_dump`, kept as a private workflow artifact, plus JSON export per sheet                                                          |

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
- **Saving is field-level, not whole-document.** Every edit calls `patch_character(id, path, value)`, a Postgres function that changes only that one field (`jsonb_set`), increments `version` and writes a `character_log` row. Two people editing _different_ fields never overwrite each other. On the _same_ field, the last edit wins.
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
- **Music:** two channels, _Música_ and _Ambiente_ (e.g. rain under the music). Controls: play/pause/stop, next track, loop, fade in/out, crossfade. Players can set their own volume or mute, which doesn't affect anyone else.
- **Scenes** (presets): one click sets music + ambience, for example "Combate" or "Velvet Room".
- **Cutscenes:** a full-screen video overlay on every player's screen. Only the GM can pause, seek or close it; players can't skip. Music fades down automatically while a video plays.
- **GM control panel:** a separate page, so it can sit on a second monitor. It has the media library with upload, playlists, scenes, a cutscene queue, and a list of who is connected and ready.

## 7. Screens

| Screen         | Who                     | Content                                                                                                                       |
| -------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Login          | everyone                | username + password                                                                                                           |
| Ficha          | player (own) / GM (any) | Layout page 1, plus Iniciativa, Movimento, Cargas de Sorte, Pts. de Aspecto; attributes shown as base + Persona bonus = total |
| Informações    | same                    | Layout page 2. Inventory becomes unlimited rows; PR (money) is added                                                          |
| Persona        | same                    | Layout page 3. Slot count depends on class; a "set active" button; spell **Usos** get −/+ buttons                             |
| GM · Grupo     | GM                      | Live card per player: portrait, PV/Energia/PM bars, active Persona, conditions, resistances. Click to open the full sheet     |
| GM · Ações     | GM                      | Give EXP/PR to all or some players, short/long rest, "novo dia" (luck charges), reset spell uses, apply a condition           |
| GM · Mídia     | GM                      | Control panel from §6                                                                                                         |
| GM · Jogadores | GM                      | Create a player, reset password, assign a character, deactivate                                                               |
| GM · Histórico | GM                      | Change log per sheet, with "restaurar valor"                                                                                  |

The layout is designed for 1440 px and players mostly use PCs, so the screens are built desktop-first. On phones the columns just stack, with no dedicated mobile design.

## 8. Phases

Each phase ends with something your group can actually use. Every step is a Conventional Commit on a feature branch, merged into `main`.

**Phase 0 — Foundation** ✅ (2026-12-07)

- Vite + React + TS app, ESLint/Prettier, Vitest, GitHub Actions CI
- ✅ Vite + React + TS app, ESLint/Prettier, Vitest (first formulas tested), GitHub Actions CI + gitleaks secret scan
- ✅ App builds and runs **without** Supabase configured, showing "servidor não configurado"
- ✅ Cloudflare-ready: `wrangler.jsonc` (SPA routing), `public/_headers`, `.nvmrc`, `.env.example`
- ✅ Keep-alive workflow (inactive until secrets exist); `docs/SETUP.md` with step-by-step account setup
- ✅ Supabase project + Cloudflare Worker created; live at <https://noites-ermas.tutav.workers.dev/>
- Supabase CLI migrations folder (`supabase/migrations`) + GitHub Action to deploy migrations (starts in Phase 1)
- _Done when:_ the styled app is online at `https://noites-ermas.<subdomain>.workers.dev`.

**Phase 1 — Accounts** ✅ (2026-12-07)

- ✅ `profiles` + roles, login screen (`/entrar`), username→email mapping, sign-up disabled, "Minha conta" (change password)
- ✅ GM "Jogadores" screen + `admin-users` Edge Function (create, reset password, delete); each new player gets an empty sheet
- ✅ RLS policies + 16 pgTAP tests (player A can't read/edit B's sheet, can't promote herself, can't reassign her sheet)
- ✅ `Supabase` workflow: tests on every change, deploys migrations + functions on `main` once secrets exist
- ✅ Deployed (migrations + function) and GM account created; login confirmed working
- _Done when:_ you create your friends' accounts and they can log in.

**Phase 2 — Real-time sheet**

- ✅ Sheet schema (`src/features/sheet/schema.ts`, normalized on read) + `patch_character` (field-level, atomic) + `character_log` (GM-only history; consecutive edits of one field merged)
- ✅ Ficha, Informações (4 sub-tabs) and Persona screens following the layout; lists (Personas, spells, items, extra talents) grow with "+ Adicionar"
- ✅ Autosave (≈400 ms after typing), live sync via Realtime, sync indicator, retry queue when offline, flush on leaving the page
- ✅ Portrait and Persona art upload (resized to WebP in the browser, private `sheet-images` bucket)
- ✅ Pulled forward from Phase 3: attribute totals (base + bônus + Persona ativa), PV/Energia máx. automatic with manual override, Grau from points, Acerto/Esquiva/Iniciativa/Movimento, Portas da Morte highlight
- ✅ Active buffs (`ficha.buffs`): quick add (attribute + value + origin), on/off toggle, optional rounds with "−1 rod.", stable ids. Combat buffs add to the attribute (the "bônus" box is the read-only sum and links to Combate); social buffs add **Grau** (capped 0–V), not points. Targets come from `BUFF_TARGETS`, so new targets (PV máx., Red. de dano, …) and GM-applied buffs can be added later
- ✅ **Confidentes are shared by the whole party** (table `confidants`, one row per Arcana): read-only on every sheet (Vínculos); the GM edits them on **Mestre → Confidentes** and every sheet updates live. "Relações" (Relacionamento, Fama, Aliados, Rivais) stays per character
- ✅ New **Combate** tab (Ficha · Combate · Informações · Persona): buffs, conditions, totals, active Persona. Future home of initiative, rounds and rolls
- ✅ Classes from Livro Base + Oceano das Almas (Persona limit shown as a hint), Types incl. Água/Terra/Navi
- ✅ Tests: 58 unit, 37 database, 5 two-browser e2e (`npm run e2e`, also in CI)
- ✅ Deployed to production (2026-12-07): both migrations + site
- _Done when:_ a player edits and the GM sees it within about 1 s.

**Phase 3 — Rules automation**

- ✅ Aspectos removed (cartão e Pts. de Aspecto)
- ✅ Element icons for Types/resistances, served from the public `game-assets` bucket (uploaded from `private/` with `npm run assets:upload`; never committed)
- ✅ Level goes up automatically from EXP (manual override + ↺), level-up notice with the gains, points-to-distribute and creation warnings
- ✅ Social titles automatic per Grau (override + ↺); Disciplina I (+10 PV, +1 Energia) and II (+2 RD with armor) applied
- ✅ Work: perícia = social skill → PR/bloco by Grau, weekly income, block limits; Bolsa Acadêmica without a job
- ✅ Negative Energy: −1 VIT/AGI per 2 points, "desmaiado" at VIT 0
- ✅ Spells: "Conjurar" spends a use, or Energy = Grau when out of uses
- ✅ Persona: level hints (+1 PM/level, bonus every 3), warnings (Types limit, Fraco in own Type, skill bonus restriction)
- ✅ Conditions card in Combate (book statuses with recovery %; numeric effects applied: dice, attributes, movement, damage/turn)
- ✅ More buff targets: PV máx., Energia máx., Redução de dano, Iniciativa, Movimento
- ✅ GM **Listas** page: book lists (classes, Types, statuses) + table items; hide book items; custom statuses with automatic effects
- ✅ Tests: 117 unit, 43 database, 12 two-browser e2e
- ✅ Deployed to production (2026-12-07): both migrations, the 15 icons and the site
- ✅ **Class-specific support** for all 15 classes (`src/rules/classes.ts` + new **Classe** tab, shown only when the class has resources):
  - Generic: limited-use powers (por dia / por combate / por nível) with Usar/↺, point pools, power reminders, Persona/Type/spell limits per class
  - Supressor (Modo Orguia: applies +2 buffs for 3 rounds, ending costs half max Energy + Choque; Máquina de Guerra trades) · Inocente (Poder dos Monolitos → Derrubado; Máquina Otimizada)
  - Emergente (Cartas de Magia for 2×Grau PM; PM → social points) · Sombra (Essência Cognitiva: own Natural Ability, PM de Sombra, deck)
  - Tocha (Pluma Coalescente effects applied to PV/Energia/RD/attributes/social) · Carta-Coringa (8 Personas) · Desconvidado (two Initial Personas, quick switch, 4 max)
  - Carta Q (Sub Persona: borrowed spells or affinities shown on the active Persona) · Devil Summoner (stock 3 + combat gains, COMP, Tyrant shards, Overclock)
  - Atendente (Pontos de Recuperação, Compendium pages) · Usuário Artificial (Berserk −10% PV each, PMA, Instabilidade)
  - Nahobino (24 spells, Sabre da Calamidade damage, Essências) · Navi (Percepção by level, Navi spells, **Oráculo d100 roller**, Contadores)
  - Marebito (Banquete bonuses applied, Gula halves Energy, Inibidor) · Mirage Master (Encore Energy, Realização, Idolasphere contact)
- ✅ GM **Ações** page: "Novo dia" and "Fim de combate" reset every sheet (uses, daily pools, Luck Charges)
- _Done when:_ changing VIT updates PV máx. everywhere live.

**Phase 4 — GM dashboard**

- ✅ **Grupo** (GM home): one live card per character — portrait, class/level, PV and Energia bars, Portas da Morte, active Persona with Type icons, conditions and buffs, owner online + which tab they're on (Realtime presence), last edit
- ✅ **Ações** for the selected characters: give EXP / PR, Descanso curto (rolls VITd6 PV + 1d6 Energia each) and longo (PV full, +Energia máx., spell uses back), apply a buff or a condition, Fim de combate, Novo dia
- ✅ **Histórico** per sheet: who changed what and when (readable field names, merged consecutive edits) with **Restaurar**
- ✅ **Notas do mestre** per character in the sheet sidebar (table `gm_notes`, GM-only by RLS)
- ✅ Fixes: Lento/Derrubado now lower the die _category_ (HDC/DDC) instead of the number of dice; a focused number field now shows changes made by others (e.g. GM damage) instead of keeping the stale draft
- ✅ Tests: 133 unit, 47 database, 16 two-browser e2e
- ✅ Deployed to production (2026-12-08): migration + site
- _Done when:_ you can run a session from the dashboard.

**Phase 5 — Music, ambience, sound effects and cutscenes**

- ✅ Shared clock (`server_time()`, NTP-style, ±3 ms locally), Web Audio playback scheduled on it with output-latency compensation and drift correction
- ✅ **Music and cutscenes start in sync**: every client that joined the session downloads/decodes first and reports ready (Realtime presence); the GM's client starts everyone at the same instant once all are ready (or "Começar agora"); late joiners land at the right position
- ✅ Music: loop, pause/continue, stop, crossfade between tracks, GM volume · Ambience: plays immediately, loop · Sound effects: instant broadcast, preloaded · Cutscenes: full screen, rate-nudged sync, only the GM can stop, music ducks
- ✅ "Entrar na sessão" dock with personal volumes per channel; GM **Mídia** page with upload (private `media` bucket, 50 MB/file), library and live controls
- ✅ Fixes found while testing: controller no longer restarts on auth refresh; channel teardown/reuse race; coalesced presence updates (Realtime rate limit) with auto-reconnect
- ✅ Tests: 144 unit, 55 database, 20 e2e (incl. two-browser sync: music < 60 ms apart, cutscene < 120 ms)
- ✅ Deployed (2026-12-08). Follow-ups after testing with a phone on mobile data:
  - Cutscenes: one gesture-unlocked `<video>`, rate-nudged follower that no longer seek-storms on slow devices, fits any screen; uploads warn when a video isn't H.264 (cutscenes must be H.264/AAC MP4)
  - Rules: music and ambience never play together; a cutscene pauses the music, stops it (and the ambience) with "Parar música", or brings its own music that starts on the same instant and keeps playing afterwards
  - Fade in/out per channel; crossfade or "fade out, then in" between musics, all on the shared clock
  - Music follows the timeline with ≤0.3% playback-rate changes instead of restarts (devices' audio clocks drift); sync readout in the dock
  - Optimistic controls everywhere (sheet checkboxes, GM media controls, list hide/show, confidants); a sheet click no longer re-renders the whole sheet several times
- ✅ Tests: 175 unit, 58 database, 22 e2e
- ✅ Media player v2 (2026-12-22): one pill tab per channel (Música → Ambiente → Efeitos → Cutscenes), lists in the GM's order (arrows; drag and drop for the queue and the effects grid)
  - Music and cutscenes never start by themselves: "Começar" unlocks once everyone loaded; "Parar" cancels the loading ("Começar agora" is gone)
  - Music: a shared queue that advances by itself (everyone preloads the next track), three-state loop (off / repeat the queue / repeat this item), waveform progress, playback points per track (zoomable editor with a GM-only preview) and the areas between them, playable or queueable
  - Cutscenes stop music and ambience by default; "Pausar música e ambiente em vez de parar" pauses both
  - Effects: equal blocks, the GM's effect volume travels with each one, the eye previews it for the GM alone
- _Done when:_ the table plays music and cutscenes together without anyone noticing a delay.

**Phase 6 — Polish and extras** (pick by priority)

- ✅ **Backups (2026-12-08):** sheet export (everyone) / import (GM, from a sheet file or a full backup, recorded in the history); GM **Backup** page downloads everything as JSON; `Weekly backup` workflow dumps the database every Sunday, encrypted with `BACKUP_PASSPHRASE`, kept 90 days; restore tested end-to-end (docs/SETUP.md §8). PDF export dropped for now
- ✅ Level (Nível) and EXP: only the GM changes them (enforced in `patch_character`; read-only for players). Trial — revert if the table doesn't like it
- ✅ **Compendium (2026-12-09)**: table `compendium` (everyone reads, GM writes); page **Compêndio** with search and filters (Tipo/Tier)
  - extracted from the PDFs on the GM's PC by `private/compendium/*.py` (PyMuPDF; never committed): 412 spells (book + Oceano I/III/IV/VIII: Navi, Água, Terra, Fusão), 89 weapons, 32 armors, 34 accessories, 64 items. Production gets the data through **Compêndio → Importar arquivo** (GM); locally `npm run compendium:seed`
  - "📖 do compêndio" in every spell list (Personas, Sombra deck), the equipment (arma, armadura, acessório, arma secundária) and the inventory (items keep their effect)
  - automatic: weapon damage formula → "🎲 Dano" (FOR/MAG/HAB, 2SOR…), armor RD formula (VIT + 2, 2VIT) into Red. de dano, bonuses written in equipment (+1 MAG, +10 PV, +2 Lim. Energia, Mover +2, +2 Pts. Charme, +2 Redução de Dano), "Requer N FOR" (too heavy → no RD, movement 1, warning)
  - left out for now: Oceano I p. 11 weapons/armor (garbled two-column layout)
  - bestiary: 329 Personas/Shadows (book + Oceano I–IV) with Arcana, level, PV, attributes, types and resistances (read from the icon images: hash or visual match), skills, natural ability, disposition. **Persona do compêndio** adds one to the sheet (its skills become the compendium's full spells when the name matches); the combat tracker's **Do bestiário** fills an enemy and keeps its sheet (attributes, interactions, skills) at hand
  - new resistance **Arma** (the book's Gun subtype) on every Persona
- ✅ **Dice roller (2026-12-09)**, inspired by Google's: **Dados** button in the sidebar opens a drawer with
  - a tray (d4–d20, d100, d2 drawn as shapes, modifier) or a typed formula (`FORd10 + 2` uses the open sheet's attributes)
  - quick rolls for the open sheet: Acerto/Esquiva (die category ±, +1d6 per Luck Charge), Iniciativa, Acerto crítico (1d10 ≤ 2 + Margem, costs 1 Charge), skill tests (Grau or attribute + optional risk d4/d6, +1 per Charge, optional difficulty → "Sucesso por 3")
  - Acerto/Esquiva/Iniciativa on the sheet are clickable
  - dice are rolled by the database (`roll_dice`), so results can't be faked; Charges are taken from the sheet in the same transaction, and can also be spent after rolling (`add_luck_to_roll`, 15 min)
  - shared live log for the table (notice when someone else rolls); secret rolls (GM) / "só o mestre vê" (player); the GM can clear the log
- ✅ **Combat tracker (2026-12-09)**: GM page **Rastreador de combate**
  - start a fight with the chosen characters (Luck Charges topped up to SOR with temporary ones, which go away at the end; spent first)
  - players get a banner to roll initiative; an initiative roll in the dice roller fills their slot by itself (DB trigger). Enemy initiative: one click (secret rolls). Order: initiative, then AGI, then a random tiebreak; editable
  - enemies with PV, AGI, level, copies (Pixie A/B), hidden from players, conditions with rounds, damage/heal, defeated → skipped
  - characters: live PV/Energia/RD/Luck/buffs/conditions from the sheet; damage/heal writes to the sheet; Death's Door: 1d12 vs VIT removes a marker on the sheet
  - Próximo turno / Voltar; the turn that ends counts down its buffs and conditions (book recovery chances shown in the log)
  - Encerrar combate: temporary Luck removed, "por combate" powers back, enemy list cleared
  - everyone sees a banner with round, whose turn ("É a sua vez!") and the public order (no enemy PV, no hidden enemies)
- ✅ **Calendar (2026-12-09)**: page **Calendário** (month grid, Sunday first) and the in-game day + period in the sidebar for everyone. GM: set today, **Avançar período** (the book's scene periods: Madrugada, Manhã, Almoço, Tarde, Após a Escola, Noite; after Noite comes the next day), colored marks per day (can be hidden from players), and private notes for the whole day and for each of the four blocks (Madrugada, Manhã, Tarde, Noite; autosaved; ✎ on days with notes). The campaign takes place in 2024: the calendar starts on 2024-01-01
- ✅ **NPC codex (2026-12-10)**: page **NPCs** for everyone. The GM creates NPCs (hidden until revealed; players never get hidden ones, not even their portraits), with portrait, group, optional Arcana and an optional "Confidente desta Arcana" link (one per Arcana; the shared Confidant row takes the NPC's name and keeps its Rank), a description players see, and secret notes only the GM sees. Search, group filter, "Só Confidentes"
- ✅ **Handouts (2026-12-10)**: GM page **Handouts**: image + title + description; Enviar agora / Salvar sem enviar / Pré-visualizar (only on the GM's screen); saved list with Reenviar and Apagar. Players: a dark overlay blocks the app, the handout slides in from the left to the center (image left, title and description right), can be clicked away after 3 s (slides out to the right while the overlay fades). Several in a row are queued. Drafts and their images are invisible to players. Sending (or resending) goes to **Todos** or to chosen players; the others never receive it nor its image
- ✅ Tests: 242 unit, 118 database, 38 e2e

**Phase 7 — Review and leftovers**

- ✅ **Security & performance review (2026-12-11)**: every table has RLS and `anon` has no access; security-definer RPCs check the caller; the `admin-users` function checks the GM. Fixed:
  - media library: players only see (and download) what is on a playback channel, plus sound effects; the GM's upcoming tracks and cutscenes stay secret
  - realtime `presenca` and `midia` channels are private (logged-in users only; only the GM broadcasts sound effects)
  - pages outside the sheet load on demand, and libraries ship in their own `vendor` file (app code 224 → 64 kB gzip; the 138 kB of libraries stay cached between deploys)
  - indexes on `dice_rolls.character_id` and `character_log.at`
  - accepted: a player could type a big modifier into their own roll (it shows on the roll card); the compendium's Personas (with resistances) are visible to players by design
- ✅ **Compendium leftovers (2026-12-11)**: 966 entries. Oceano I p. 11 weapons (Granadas Strega, Machado-Corrente, Idas, Lâmina Tenaz) and armors (Jaqueta do Profissional, Vestido Lolita, Cinto e Jeans) added; 22 bosses got their Arcana (it sits after the Nível/Disposição columns); three entries named after a column ("Disposição:", "Nível 13", "Nível 16") are Dionísio, Grinalda Envenenada and Frigid Wyrm; a mission page is no longer read as a Shadow. The 16 left without Arcana have none in the books (human enemies, summons, "Arcana Desconhecida"). **Importar arquivo** now replaces the whole compendium by default (entries missing from the file are deleted)
- ✅ **Compendium pages (2026-12-11)**: 30 entries per page (Anterior / Próxima, "Página 1 de 14 · 1–30 de 412"), on the Compêndio page and in every "📖 do compêndio" picker; a new search or filter goes back to page 1

## 9. Open questions

None right now. The full original list is in `docs/QUESTIONS.md`.

Answered on 2026-12-08: only the GM changes level and EXP (trial); a dice roller is wanted, inspired by Google's; _Oceano das Almas_ (supplement) content is allowed.

Answered on 2026-12-07: the repo is public; Marcadores are the Portas da Morte counters; all book classes are allowed; players use PCs; there were no accounts yet, so `docs/SETUP.md` was written.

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
