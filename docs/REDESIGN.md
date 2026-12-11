# Redesign "caderno de campo noturno" · Migration plan

Status: **in progress (2026-12-12)**. Phases 0–4 done on `redesign`; next: Phase 5 (finish and merge).

This plan moves the whole app to the new Vagalumes design system in one go, on a separate branch,
without changing how the app behaves except for the few new features listed in §7.

## 1. Sources of truth

| What                | Where                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------- |
| Design system       | "Vagalumes" Design System artifact (tokens, components, icon set, usage rules)          |
| Screens             | "Vagalumes — telas do redesign" Design canvas (31 artboards, player + GM, Noite + Dia)  |
| Brief and decisions | Redesign report doc, section "Decisões"                                                 |
| Behaviour and data  | This repo (`PLAN.md`, `src/`, `supabase/`). The redesign does not change rules or data. |

The canvas wins over this document for anything visual. This document wins for order, scope and
backend changes. Example names and texts on the canvas (Ayumi, Hikari, spell names, class text) are
placeholders.

## 2. Ground rules

- **Whole app at once**, on the branch `redesign`. `main` stays as it is and keeps deploying.
  Cloudflare builds a preview URL for the branch, so the group can try it before the merge.
- The branch can be visually half-done between phases; it must always **build, typecheck and pass
  the unit tests**. e2e is fixed per phase (see §8).
- **No behaviour changes** beyond §7. Same routes, same data, same realtime, same permissions.
- **Desktop first**, but every layout uses the new grid (flex-wrap / minmax) so mobile can come next
  without rewrites. No fixed widths except the sidebar and control heights.
- Explanations go in the `Tip` ("?") component, never as text under a field. Errors stay visible.
- Decoration stays minimal ("a few touches, not a costume"): no glowing dots, no tape except the
  handout, no tilt on forms.
- **The UI is fluid.** Things move, appear and change with meaningful motion, so the app feels
  alive and every change is easy to follow. Motion is part of each component and screen, not a
  final coat of paint. Rules and catalogue in §11.
- Repo is public: no book text, no compendium data, no game art in git. Game art goes to the
  `game-assets` bucket through `npm run assets:upload`.
- Conventional Commits, e.g. `feat(ui): add Meter`, `refactor(sheet): move Ficha tab to new layout`.
  Asking before any push to `main` and before any `supabase … --yes` still applies.

## 3. Phase 0 — Foundation

1. Create the `redesign` branch.
2. **Fonts**: Newsreader (display, lore), Gochi Hand (labels, notes), Instrument Sans (UI text),
   Martian Mono (numbers, eyebrows). Self-host with `@fontsource/*` packages (all OFL, $0, no
   third-party requests). Subset to Latin.
3. **Tokens**: replace `src/ui/tokens.css` with the design system's `tokens.css` (themes `dark`
   "Noite" and `light` "Dia", spacing, radius, z-index, type classes). Keep `tokens.json` next to
   it as the source and add a small script that regenerates the CSS from it.
4. **Theme switch**: `data-theme` on `<html>`. Order: account setting → `prefers-color-scheme` →
   Noite. Apply before first paint (inline script in `index.html`) to avoid a flash.
5. **Desk background**: `body` gets `--desk` + the 40px `--grid-major` lines; replaces the current
   page background in `base.css`.
6. **Icons**: one `Icon` component with the 31 design-system glyphs as inline SVG paths (24×24,
   stroke 1.75, `currentColor`). Add the missing ones found on the canvas: `volume`, `eye-off`.
   Remove every emoji used as an icon.
7. **Social skill icons**: extend `scripts/upload-assets.mjs` with `private/Socials/*.png` →
   `game-assets/socials/<key>.png` (Knowledge→conhecimento, Discipline→disciplina,
   Kindness→empatia, Charm→charme, Expression→expressao, Guts→coragem). Add `SocialIcon`, same
   pattern as `ElementIcon` (falls back to the name when the image is missing).
8. **Motion tokens and helpers** (§11.2, §11.4): durations and easings in `tokens.css`, the
   reduced-motion switch, and the small animation helpers.

## 4. Phase 1 — Components (`src/ui/`)

Rewrite the design-system components as typed React components, one folder each, CSS next to the
component (no new global classes). Each gets a Vitest test for its accessible role/label and
states. Each component ships with its motion from §11.3 (enter, leave, state change, hover/press).

| Component                          | Notes                                                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `Button`                           | `primary` (lantern), `secondary` (hand-drawn border), `ghost`, `danger`; `sm`/`md`; icon-only needs `aria-label`              |
| `Card`                             | tones `default`/`lit`/`sunken`; optional eyebrow, title with squiggle, actions; `CardLink` for whole-card links               |
| `Tabs`                             | index dividers; keyboard arrows; optional icon and count                                                                      |
| `SubTabs`                          | the pill switch used inside Informações                                                                                       |
| `Field`                            | label (hand font) + `Tip` + error; wraps `Input`, `NumberInput`, `Select`, `TextArea`, `FileInput`                            |
| `Tip`                              | "?" button with a tooltip on hover and focus                                                                                  |
| `Meter`                            | ticks per point, per 5 when max > 50, cells when max ≤ 12; `is-strong` past 50% for glow meters                               |
| `Stamp`                            | small status label with optional remove button                                                                                |
| `Note`                             | handwritten note ("salvo agora", warnings)                                                                                    |
| `Dialog`                           | torn note; `danger` tone with wax seal; focus trap; replaces all 14 `confirm()`/`alert()` calls through a `useConfirm()` hook |
| `Toast`                            | roll results and short confirmations                                                                                          |
| `Sidebar`                          | ribbon bookmarks, collapsible (icons only), sections Sessão / Mundo / Administração for the GM                                |
| `Skeleton`, `EmptyState`, `Banner` | loading, empty and offline/error states from the "Estados" artboard                                                           |

The existing local-first inputs (`LocalFirstInputs.tsx`, `useLocalFirst.ts`) keep their logic; only
their markup moves onto `Field`/`Input`.

Add a dev-only route `/dev/ui` that shows every component in both themes, to check them without
opening the app pages. It also has a **motion lab**: a "replay" button next to each animation,
a slow-motion toggle (×5) and a reduced-motion toggle, so the feel can be reviewed with the user
before it spreads across the screens.

## 5. Phase 2 — Shell and global pieces

- `Shell.tsx`: new `Sidebar`; the sidebar never changes per page. Sheet sections are `Tabs` on the
  sheet page (fixes "the sheet's controls only appear in the sidebar after opening it").
- Collapsed state remembered per account (§6), default from Minha conta.
- Login (`/entrar`), 404 page, offline banner, global loading skeleton.
- Session overlays, all over any page:
  - combat banner (round + turn order, "you're next"),
  - roll toasts,
  - dice drawer (right side),
  - handout overlay (taped card, centred),
  - media dock (bottom-left),
  - cutscene (full screen, no title, collapsed volume that opens on hover/focus).
- Page and theme changes use the View Transitions API (§11.3).

Done 2026-12-11. Notes from building it:

- Page changes use a CSS entrance on the page (fade + 8px rise, keyed by page; a sheet's tabs
  don't count) instead of View Transitions: the app uses `BrowserRouter`, where router-driven
  view transitions aren't available. Theme changes use `switchTheme()` (View Transition "lamp");
  the switch itself arrives with Minha conta in Phase 4.
- The collapsed sidebar is remembered per browser (localStorage) for now; the per-account
  default (`profiles.sidebar_collapsed`) comes with its migration in Phase 4.
- The sheet header (portrait, name, save status, Rolar dados, Histórico, files) is a first
  version; Phase 3 finishes it. GM notes moved to a card under the tabs.
- The dice drawer keeps making room for itself on wide screens (≥ 1100px) so the sheet stays
  visible while rolling; below that it dims the page without blocking it.
- Music progress line in the dock: not yet (needs the track length from the audio engine).

## 6. Phase 3 — Character sheet (`/ficha/:id/:tab?`)

Order by use: header → Ficha → Combate → Persona → Classe → Informações.

- **Header**: portrait, name, "salvo agora", Rolar dados; classe, arcano, jogador(a), nível (GM only).
- **Ficha**: Vitais + Equipamento principal, Atributos (green when buffed, origin in the Tip),
  Buffs e condições, Habilidades sociais (social icons, points box, grade box).
- **Combate**: condições and buffs as rows (toggle, rounds, Passar rodada); side column with Totais
  using the same attribute boxes as Ficha, roll buttons, Persona ativa.
- **Persona**: Persona list, identity (nível/PM row, arcano/convicção row), type chips with element
  icons, resistances grid coloured by value, combat/social bonus blocks, spell deck with type icon
  and Conjurar.
- **Classe**: class header with limits, the class's own sections, uses (lit pip per remaining use),
  class powers, link to the class description. The ~15 special sections (Cartas de Magia, Orguia,
  Monólitos, Pluma, Berserk, Navi, Devil Summoner…) follow the Cartas de Magia pattern; review
  each one with the user while building.
- **Informações**: sub-tabs Progresso, Inventário, Vínculos, Biografia.
- **Live values move** (§11.3 "Values"): PV/Energia meters drain or fill, totals roll to the new
  number, and anything changed by someone else (usually the GM) glows briefly so the player sees
  what happened.

Done 2026-12-12. Notes from building it:

- Header: class, arcana, player and level are fields under the name (level locked for
  players, showing the automatic value).
- Spells stay editable inline (name as a title-style field, meta row, effect) instead of a
  read card with an edit button: picked spells must be fillable right away, and players edit
  them often at the table.
- "Changed by someone else": `SheetSync` records each newer server copy with `updated_by` and
  the previous data; `useRemoteFlash(path)` lights fields, attribute boxes and vitals for ~2 s
  when another user changed them (static mark under reduced motion, cleared on focus).
- Class sections: Cartas de Magia got the card pattern; the other 14 sections use the
  notebook look through the sheet's style bridge (rule-separated sections, new buttons and
  fields) and still need the one-by-one review with the user.
- Tab panels have no accessible name (a panel named "Classe" also matched the "Classe"
  field); `Field` tips are named just "Ajuda" for the same reason.

## 7. Phase 4 — Other pages

Player and shared: Início/Grupo, Calendário, NPCs, Compêndio, Minha conta.
GM: Grupo, Combate, Mídia, Handouts, Ações, Confidentes, Listas, Jogadores, Backup, Histórico,
NPCs (editor: hidden = dashed card, secret notes), Compêndio (import strip at the bottom).

### New features that come with the redesign

| Feature                                           | Status    | Backend change                                                                                                                                                                                 |
| ------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme Noite/Dia in Minha conta                    | approved  | `profiles.theme text check (theme in ('dark','light'))`                                                                                                                                        |
| "Começar com o menu recolhido"                    | approved  | `profiles.sidebar_collapsed boolean default false`                                                                                                                                             |
| "Desfazer" per line in Histórico                  | approved  | GM-only RPC that writes the old value back and logs it as a new change                                                                                                                         |
| Class description page (Listas → Classes)         | approved  | `list_items.data` gains `frase`, `descricao` (long text), `secoes`. Book text is entered in the app or imported from `private/`, never committed. The quote block hides when `frase` is empty. |
| Social skill icons                                | approved  | none (bucket upload, §3)                                                                                                                                                                       |
| Offline queue ("3 mudanças esperando")            | to review | none expected; client side on top of `useLocalFirst`                                                                                                                                           |
| Save conflict ("usar o do mestre / manter o meu") | to review | needs a revision check on sheet writes                                                                                                                                                         |
| "Mandar como handout" from the Compêndio          | to review | none (reuses handouts)                                                                                                                                                                         |

Items marked "to review" are confirmed or dropped with the user when their phase starts.

Done 2026-12-12. Notes from building it:

- Every page took the notebook look at once by restyling the pre-redesign global classes
  (`card`, `page-title`, `label`, `input`, `btn`, `table`, `chip`, `tabs`…); pages with an
  artboard got their own layout on top: Grupo (whole-card links, presence dot, meters,
  latest rolls), player home, Minha conta, Histórico, NPCs, the class description page.
  Barlow (Google Fonts) is gone; no emoji are used as icons any more.
- Theme and "start collapsed": migration `20261212000000_profile_preferences` (columns +
  `set_my_preferences()`, pgTAP tests). The app reads them in a separate query, so it keeps
  working on a server without the migration (the choice then lasts in that browser).
- "Desfazer" in Histórico reuses `patch_character` (GM-only for other people's sheets, and
  the write is logged as a new change): no new RPC was needed.
- Class description: stored in the class's `list_items.data` (`frase`, `descricao`,
  `secoes`), edited by the GM on `/classes/:key`. Showing a hidden book class again now keeps
  its row instead of deleting it, so the description survives.
- Not built (still "to review"): offline queue count, save conflict, "Mandar como handout".
  Migrations get pgTAP tests like the existing ones.

## 8. Phase 5 — Finish and merge

1. **Dia theme pass** on every page (contrast ≥ 4.5:1 for text, 3:1 for controls and focus rings).
2. **Accessibility**: keyboard path through Sidebar, Tabs, Dialog, Tip; reduced motion checked on
   every screen (§11.5).
3. **Motion pass**: walk every flow in the app (open sheet, take damage, roll, receive a handout,
   start combat, change theme) and fix anything that jumps, lags or moves without a reason.
4. **Narrow screens**: check 375px and 768px don't break (no horizontal scroll); real mobile
   layout stays for after the redesign.
5. **Cleanup**: delete the old global CSS (`base.css` leftovers and the per-feature CSS files that
   were replaced), old tokens, emoji icons, unused classes.
6. **Tests**: unit tests green; e2e specs updated (they should find things by role and label, so
   most survive; selectors that used old class names are replaced). Playwright runs with
   `reducedMotion: 'reduce'` so animations never make tests flaky.
7. Update `PLAN.md` (§1 "Visual design" row, §7 Screens) and the README screenshots.
8. Try the preview URL with the group in a real session.
9. Merge `redesign` into `main` after the user's OK.

## 9. Order of work and rough size

| Step | Scope                                                           | Size   |
| ---- | --------------------------------------------------------------- | ------ |
| 0    | Foundation (fonts, tokens, theme, icons, assets, motion tokens) | small  |
| 1    | Components with their motion + `/dev/ui` motion lab             | medium |
| 2    | Shell, login, overlays                                          | medium |
| 3    | Character sheet (all tabs)                                      | large  |
| 4    | Other pages + new features                                      | large  |
| 5    | Dia pass, a11y, motion pass, cleanup, tests, merge              | medium |

Each step ends with a preview deploy the user can open and comment on.

## 10. Risks

- **Long-lived branch**: fixes made on `main` meanwhile must be merged into `redesign` often
  (at least once per phase) to avoid a painful final merge.
- **Class sections**: 15 bespoke UIs; the biggest unknown in size. Done last within Phase 3.
- **Fonts and bundle size**: four families; load only the weights used (Newsreader 400/500 italic,
  Instrument Sans 400/500/600, Martian Mono 500/600, Gochi Hand 400).
- **Book text**: the class description page must never ship book text in the bundle; it is data.
- **Motion cost**: too much motion turns tiring in a 4-hour session. Keep it short, keep repeated
  actions (typing a number, ticking a box) almost still, and save the bigger moments for rare
  events (critical roll, combat start, handout arriving).

## 11. Motion

### 11.1 Principles

- **Motion explains change.** Every animation answers "where did this come from, where did it go,
  what just changed?". No motion that is only decoration.
- **Fast feedback.** Hover and press respond at once (≤ 100 ms); nothing blocks input while it
  animates, and every animation can be interrupted by the next action.
- **Short.** Most transitions are 160–240 ms; large surfaces (dialog, drawer, page) up to 360 ms;
  only rare "moments" (critical, combat start, cutscene) go longer.
- **The notebook's own vocabulary.** Paper slides and settles (small overshoot, never bouncy);
  ink writes in; stamps press down; the firefly green _lights up_ and fades, like the insect.
- **Frequent = quiet, rare = expressive.** Typing and toggles barely move; a critical hit glows.
- **Smooth.** Animate only `transform`, `opacity`, `clip-path` and colours (60 fps). Height changes
  use the `grid-template-rows: 0fr → 1fr` technique or FLIP, never animated `height`/`top`.

### 11.2 Tokens

Added to `tokens.css` (and the design system's `tokens.json`):

| Token           | Value                              | Use                                             |
| --------------- | ---------------------------------- | ----------------------------------------------- |
| `--dur-instant` | 100ms                              | hover, press, focus ring                        |
| `--dur-fast`    | 160ms                              | tooltips, stamps, small state changes           |
| `--dur-base`    | 240ms                              | tabs, list items, toasts, meters                |
| `--dur-slow`    | 360ms                              | dialog, drawer, page change, sidebar collapse   |
| `--dur-moment`  | 700ms                              | critical roll, combat start, handout arriving   |
| `--ease-out`    | `cubic-bezier(0.2, 0.8, 0.2, 1)`   | things entering                                 |
| `--ease-in`     | `cubic-bezier(0.4, 0, 1, 1)`       | things leaving                                  |
| `--ease-paper`  | `cubic-bezier(0.34, 1.3, 0.64, 1)` | paper settling (tiny overshoot)                 |
| `--ease-glow`   | `cubic-bezier(0.45, 0, 0.55, 1)`   | glows pulsing and fading                        |
| `--stagger`     | 30ms                               | delay between items of a list appearing (max 8) |

### 11.3 Catalogue

**Navigation**

- **Page change**: View Transitions API. The page's sheet fades and rises 8 px; the sidebar stays
  still as the anchor. Browsers without the API just switch instantly.
- **Sidebar**: the active ribbon slides from the old item to the new one; collapsing animates the
  width while labels fade out first.
- **Tabs**: the open divider moves to the new tab; the panel cross-fades with a 6 px slide in the
  direction of the tab (left or right).
- **Sub-tabs (Informações)**: the pill's raised background slides under the new option.
- **Theme change (Noite ⇄ Dia)**: a View Transition that reveals the new theme in a circle growing
  from the switch, like turning on a lamp. Reduced motion: plain cross-fade.

**Surfaces**

- **Cards and lists appearing** (Grupo, NPCs, Compêndio, Listas): fade + 8 px rise with `--stagger`.
  Only on the first load of a page, not on every realtime update.
- **List add/remove** (buffs, condições, items, spells, Personas): new rows open their height and
  fade in; removed rows fade, then close the gap. Reordering (turn order, sorting) uses FLIP so rows
  glide to their new place.
- **Dialog**: scrim fades; the note drops 12 px and settles with `--ease-paper`; the danger seal
  stamps (scale 1.15 → 1, `--dur-fast`). Closing reverses faster.
- **Dice drawer**: slides in from the right edge; the page behind dims.
- **Tip**: fades and rises 2 px after a 120 ms hover delay (so passing the mouse over doesn't flash
  it); appears at once on keyboard focus.
- **Toasts**: slide in from the bottom-right; the stack reflows smoothly; leave to the right.

**Values (the sheet coming alive)**

- **Meters**: the fill animates to the new value. Damage: the lost part turns red and drains a
  moment later (the player sees how much was lost). Healing: the fill grows with a short green
  glow. Passing 50% on a glow meter starts the shimmer.
- **Numbers** (PV, Energia, totals, attributes, PR): the value rolls to the new number (count up or
  down, `--dur-base`).
- **Buff applied**: the affected attribute box lights its green border, then settles to the
  steady "buffed" style.
- **Changed by someone else**: any field updated by realtime (e.g. the GM changed your PV or
  added a condition) gets a soft green highlight that fades over ~2 s.
- **Saving**: "salvo agora" writes in (left-to-right `clip-path` reveal, like ink) and then fades to
  pencil grey. Offline: it turns amber without moving.
- **Uses (Classe tab)**: spending a use dims its firefly pip like a light going out; recovering it
  lights it back.
- **Stamps** (conditions): applied with a small press (scale + 1.5° tilt settling); removed with a
  fade and shrink.

**Session moments**

- **Rolling dice**: the dice tumble for ~400 ms, then the total counts up. A critical makes the total
  glow green with a firefly burst; a failure on Portas da Morte flashes red once.
- **Combat starts**: the combat banner slides down from the top (`--dur-moment`); when the turn
  passes, the glow moves from one name to the next; "você é a próxima" fades in on the turn before
  yours.
- **Handout arrives**: the scrim fades, the taped card slides up and settles with a slight tilt.
- **Cutscene**: fades from black and back; the volume pill opens sideways on hover.
- **Media dock**: slides up when music starts; the progress line moves continuously.

**Interaction feedback**

- **Buttons**: lift 1 px on hover, press 1 px down; the lantern (primary) brightens its glow.
- **Whole-card links**: the card lifts its shadow slightly on hover.
- **Inputs**: the baseline thickens and turns green on focus.
- **Loading**: skeletons shimmer slowly; content replaces them with a short cross-fade, never a
  jump.

### 11.4 Implementation

- **CSS first**: transitions and keyframes using the tokens, inside each component's CSS.
- **View Transitions API** for route and theme changes (`document.startViewTransition`, wrapped in
  a helper that falls back to an instant change).
- **Web Animations API** through two small helpers in `src/ui/motion/`:
  `useFlip()` for reorder and add/remove, and `useAnimatedNumber()` for rolling numbers and
  meters. No animation library unless these turn out not to be enough; if one is needed, check its
  bundle size first.
- **Realtime highlight**: a `useChangedFlash(value, source)` hook that flashes only when the change
  came from another user, never from the user's own typing.

### 11.5 Reduced motion

`@media (prefers-reduced-motion: reduce)` sets every duration token close to 0 and swaps movement
for a plain fade. Shimmer, flicker, tumble and bursts are off. The helpers in §11.4 read the same
setting. Meaning must never depend on motion alone: the realtime highlight also leaves a static
mark until the field is focused, and the roll result is always shown as text.
