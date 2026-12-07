# Vagalumes — Discovery Questionnaire

Project: real-time character sheets + GM dashboard + shared music/cutscene player
for the **Noites Ermas** campaign, system **Grimório do Coração**.

How to answer: write directly under each question (or reply in chat as `C4: ...`).
"Don't care / you decide" is a valid answer — I'll use the default in _[brackets]_ where given.

I already read `vagalumes-layout.zip` (Ficha, Informações, Persona). Questions in sections D–G
refer to fields from those mockups.

---

## A. People and scope

- **A1.** How many players are in the group (now and at most)? Will there ever be more than one table/campaign using this?
- **A2.** Is this only for _Noites Ermas_, or should it support multiple campaigns (each with its own GM, players and sheets)? _[one campaign, but a data model that doesn't block more later]_
- **A3.** Can someone other than you ever be a GM (co-GM, guest GM)?
- **A4.** Does each player have exactly one character, or can they have several (backup characters, dead characters, alts)?
- **A5.** Do you need NPCs/enemies with sheets too? Same sheet format as players, or a simplified "stat block"?
- **A6.** Will players use it **during sessions** (at the table / on a call) or also **between sessions** (editing bios, leveling up)?
- **A7.** Do you play in person, online (Discord etc.), or both? If in person, does everyone have a phone/laptop at the table?
- **A8.** What's the single most important thing for the first usable version? (Sheets only? Sheets + GM view? Music?)
- **A9.** Do you have a deadline (e.g., "next session is on X")?

## B. Platform, hosting and cost

- **B1.** Web app in the browser (works on PC + phone, nothing to install) — OK? Or do you specifically want a desktop app / mobile app? _[web app, responsive]_
- **B2.** Who hosts it? Options: (a) free cloud services (e.g., Vercel/Netlify + Supabase/Firebase), (b) a cheap paid server, (c) running on your own PC while you play. _[(a) free tier]_
- **B3.** What's your budget per month? Zero is a valid answer.
- **B4.** Do you want a custom domain (e.g., `vagalumes.com.br`), or is a free subdomain fine?
- **B5.** What's your programming experience? Do you want to maintain/extend this code yourself, or should it be "it just works" for you?
- **B6.** Any preferred languages/frameworks (TypeScript, React, Svelte, Python…)? _[TypeScript + React/Next or SvelteKit, decided in plan]_
- **B7.** Is this folder (`E:\vagalumes`) going to be a git repo? Do you want it on GitHub (private/public)?
- **B8.** Must it work offline at all (e.g., bad internet at the table), or is "requires internet" acceptable?

## C. Accounts, login and permissions

- **C1.** How should people log in? Options: Google login, Discord login, email + password, magic link by email, or just a shared campaign link + choose your name (no real accounts). _[Discord or Google login]_
- **C2.** How do players join? You send an invite link? You create their accounts? They sign up and you approve?
- **C3.** Can a player **see** other players' sheets? Fully, partially (name, portrait, HP only), or not at all?
- **C4.** Can a player **edit** other players' sheets? _[no]_
- **C5.** Can you (GM) edit any player's sheet at any time? Should the player be notified when you do?
- **C6.** Are there fields players should **not** be able to edit themselves (e.g., Nível, EXP, max HP, Rank of Confidentes, Fama), so only the GM changes them?
- **C7.** Are there fields players should **not see** at all (GM-only notes, hidden conditions, secret Persona data)?
- **C8.** Can players have private notes that even you can't read, or is everything visible to the GM? _[GM sees everything]_
- **C9.** Should you be able to "lock" sheets (e.g., during combat, or after character creation) so players can't change certain things?
- **C10.** Spectators/viewers (e.g., a stream overlay, a friend watching) — needed?

## D. The layout (vagalumes-layout.zip)

- **D1.** Is the layout final, or a starting draft I can adjust? How strictly should I follow it (colors, fonts, spacing)?
- **D2.** The mockups have a "Salvar ficha" button. Since everything is real-time, should I remove it, or turn it into something else (e.g., "saved ✓" indicator, "create snapshot")? _[replace with a sync status indicator]_
- **D3.** The mockups are designed at 1440px wide. How important is the phone layout? Will players mainly use phone or PC?
- **D4.** Light theme needed, or dark only? _[dark only, as mockup]_
- **D5.** Should the UI be in Portuguese only, or also English? _[Portuguese only]_
- **D6.** The "Retrato" (portrait): upload an image file, paste an image URL, or both? Any size limit you care about? Should portraits also be cropped (circle/square)?
- **D7.** Is there a design for the **GM dashboard**, the **character list/home**, and the **login screen**, or should I design those in the same style?
- **D8.** Do you want visual identity for the campaign (logo, the "Vagalumes" name, firefly theme, background art)? Do you have assets?
- **D9.** Is "Vagalumes" the name of the app, the party, or something else? Should "Noites Ermas" appear anywhere?

## E. Ficha (main sheet) — game rules

The more rules I know, the more the sheet can calculate automatically. If the rulebook is a PDF/doc, sharing it would answer most of this section.

- **E1.** Can you share the _Grimório do Coração_ rules (PDF, doc, notes, link)? If not, I'll need the formulas below.
- **E2.** **Classe**: is it free text, or a fixed list? What are the classes? Does class change anything mechanically on the sheet?
- **E3.** **Arcano** (on the character, not the Persona): fixed list (the 22 Major Arcana)? Mechanical effect?
- **E4.** **Nível**: range (1–20? the Talentos go up to 20)? Is it derived from EXP automatically, or set manually?
- **E5.** **Atributos de combate** (FOR, TEC, VIT, MAG, AGI, SOR): what's the min/max? Are there derived values (modifiers) to display next to them?
- **E6.** Each attribute in the mockup seems to have more than one box. What are they? (e.g., base / bonus from Persona / total?)
- **E7.** Should the sheet show **base + Persona bonus = total** automatically when a Persona is active?
- **E8.** **Pontos de vida** and **Energia** (current / max): is max calculated from attributes/level (what formula?) or typed in?
- **E9.** Should current HP/Energia have quick +/− buttons (e.g., "take 7 damage") instead of only typing a number?
- **E10.** Can HP go negative / above max (temporary HP)?
- **E11.** **Red. de dano**: is it the armor's value, a sum of things, or typed in?
- **E12.** **Marcadores**: what are these? Counters? Checkboxes? How many? What do they track?
- **E13.** **Buffs e condições**: free text, or a list of known conditions (e.g., Atordoado, Envenenado…) with durations/turn counters? Should they auto-modify attributes?
- **E14.** **Equipamento** (Arma: Dano, Alcance, Efeito; Armadura: Red. de dano, Efeito; Acessório: Efeito): free text, or should there be an item catalog you create and players pick from?
- **E15.** Is "Dano" a dice expression (like `2d6+FOR`) that should be rollable?
- **E16.** **Habilidades sociais** (Conhecimento, Disciplina, Empatia, Charme, Expressão, Coragem) with **Pts / Grau / Título**: how do they relate? Does Grau come from Pts by thresholds? Is Título a fixed name per Grau (like Persona 5's social stats ranks)? Please share the table.
- **E17.** **Persona ativa** box on the Ficha: is it purely a summary of the selected Persona, or does switching Persona happen here?
- **E18.** Are there any other mechanics not in the mockup (initiative, movement, saving throws, sanity/stress, money)?

## F. Informações tab

**Progresso**

- **F1.** **EXP / RP / RP por Bloco**: what is RP? How is RP per Bloco determined? Should anything be calculated (e.g., level-up when EXP hits a threshold)?
- **F2.** **Ocupação / Trabalho + Perícia + Blocos trabalhados (Dom–Sáb)**: how does this work? Are blocks checkboxes per day? How many blocks per day? Do they reset weekly (in-game week)? Does it generate RP/money automatically?
- **F3.** Is there an **in-game calendar/date** (day, period of the day — like Persona's "after school / evening")? Should the GM control a shared in-game date that everyone sees?
- **F4.** **Talentos** (levels 2,4…20 + 2 Extra): free text each, or picked from a list of talents? Should slots above the character's level be locked/greyed?
- **F5.** Are 2 Extra talent slots always enough, or should they be expandable?

**Inventário**

- **F6.** Items: 9 fixed rows in the mockup. Should it be unlimited (add/remove rows)? _[unlimited]_
- **F7.** Do items need weight, value, category, or just name/description + quantity?
- **F8.** Money/currency — does the system use it? Where should it go?
- **F9.** Can the GM give items directly to a player from the dashboard (drag/send item)?
- **F10.** Party/shared inventory (stash) needed?

**Vínculos**

- **F11.** **Confidentes** (one per Arcano, 0–XXI, with Rank): is Rank 0–10? Does each confidant have extra info (description, abilities unlocked per rank, portrait)?
- **F12.** Are confidants **shared NPCs** (same NPC across players, managed by the GM) or just text each player writes?
- **F13.** Who sets the Rank — player or GM?
- **F14.** **Relacionamento / Fama / Aliados / Rivais**: free text, or structured (list of NPCs with a score)?

**Biografia**

- **F15.** All bio fields (Dados pessoais, Origem, Personalidade, Aparência, Gostos, Condição de vida) are free text — correct? Any that should be dropdowns (e.g., Signo)?
- **F16.** Should the bio support rich text (bold, italics, lists) or plain text only?
- **F17.** Should players be able to add images to their bio (gallery, reference art)?

## G. Persona tab

- **G1.** Mockup shows **7 Persona slots**. Is 7 the max? Does it depend on level/class? Can it be unlimited?
- **G2.** Can every character have Personas, or only some classes (e.g., a "Wild Card" can have many, others one)?
- **G3.** How is the **active Persona** chosen — player selects, GM approves, any time or only on their turn? Should the GM see and be able to change it?
- **G4.** **SP**: is it the Persona's own pool, or the character's Energia? Current/max?
- **G5.** **Convicção**: what is it? Free text or a value?
- **G6.** **Tipos**: what are the valid types? Multiple per Persona? (The mockup has several slots.)
- **G7.** **Resistências** (Fogo, Físico, Gelo, Elétrico, Vento, Psíquico, Nuclear, Luz, Trevas, Status, Intel): what values are allowed? (e.g., Normal / Fraco / Resiste / Nulo / Reflete / Absorve). Should I use a dropdown with icons/colors?
- **G8.** "Status" and "Intel" in the resistance list — what do they mean here?
- **G9.** **Habilidade natural**: free text, or chosen from a list?
- **G10.** **Bônus** (combat + social attributes added while active): confirm they add to the character's totals automatically.
- **G11.** **Magias** (up to 8): fields are Nome, Grau, Tipo, Cat., Alvo, Efeito, Usos (x / y), Repr. — what are **Cat.** and **Repr.**? What values do Grau/Tipo/Cat./Alvo take (fixed lists)?
- **G12.** Is 8 the max number of spells per Persona?
- **G13.** Should "Usos" have a one-click "use spell" button that decreases it (and maybe spends SP/Energia)? When do uses reset (per combat, per rest, per session)? Should the GM be able to reset everyone's at once?
- **G14.** Should there be a **spell/Persona compendium** (a library you create once, players pick from) instead of retyping everything?
- **G15.** Can Personas level up separately from the character? Fusion mechanics or anything like that the sheet should support?
- **G16.** **Arte da Persona**: upload an image like the portrait?

## H. Dice and rolls (not in the mockup)

- **H1.** Do you want a built-in dice roller at all, or do you roll physical dice / use Discord bots?
- **H2.** If yes: what dice does the system use (d20, d6 pools, 2d10…)? What's the basic roll formula (e.g., d20 + attribute)?
- **H3.** Should clicking an attribute/skill/spell roll it automatically with the right modifier?
- **H4.** Should rolls be visible to everyone (shared roll log), only to the GM, or selectable (public / GM-only / private)?
- **H5.** Should the GM be able to make hidden rolls?
- **H6.** Critical hits/fails, advantage/disadvantage, or similar mechanics to support?
- **H7.** Do you want a roll history log saved per session?

## I. Real-time behaviour

- **I1.** Every keystroke saves automatically and appears on other screens within ~1 second — is that the expectation? _[yes, debounced autosave per field]_
- **I2.** If you (GM) and the player edit the **same field** at the same time, who wins? (Last edit wins is simplest; fine?) _[last write wins per field]_
- **I3.** Should others see **who** is editing/viewing (presence dots, "Ana is editing Biografia")?
- **I4.** Do you want an **edit history** per sheet ("who changed HP from 30 to 22, when") and the ability to undo/restore?
- **I5.** Should you get a live notification when a player changes something important (HP, level, active Persona)?
- **I6.** If someone's internet drops, should their edits be queued and sent when back online, with a warning?
- **I7.** "Snapshots": would you like to save a version of every sheet at the end of each session (e.g., "Sessão 12") to compare later?

## J. GM dashboard

- **J1.** What do you want to see at a glance for each player? (e.g., portrait, name, HP/Energia/SP bars, active Persona, conditions, resistances, social stats)
- **J2.** Should the dashboard update live as players change things? _[yes]_
- **J3.** Can you edit values directly from the dashboard (e.g., damage everyone in an area, heal the party, give EXP to all)?
- **J4.** Bulk actions you'd use: give EXP/RP to everyone, reset spell uses, rest (restore HP/SP), advance in-game day, apply a condition to several players?
- **J5.** Do you want a **combat tracker** (initiative order, turns, rounds, enemies with HP, highlighting whose turn it is) visible to players?
- **J6.** Should enemies' weaknesses be **discoverable** — e.g., players see "???" until you reveal a resistance (like Persona's analysis)? (Maybe what "Intel" means?)
- **J7.** GM-only notes: per session, per player, per NPC? Do you want a session planner/notes area?
- **J8.** NPC/enemy management: do you want to create and save NPCs and enemies (with Personas/stats) in the dashboard?
- **J9.** Handouts: send an image/text/letter to one player or everyone (pops up on their screen)?
- **J10.** Do you want to **send private messages** or secret info to one player?
- **J11.** Should the dashboard work well on a second monitor / be a separate "control panel" page from the overview?
- **J12.** Should you be able to see each player's full sheet in a tab inside the dashboard, or open them separately?

## K. Shared music player

- **K1.** Where does the music come from? (a) audio files you upload (mp3/ogg), (b) YouTube links, (c) Spotify, (d) mix. **Note:** Spotify can't be synced for everyone without each player having Premium and their own login; YouTube embeds work but with ads/limitations; uploaded files are the most reliable. _[uploaded files]_
- **K2.** Roughly how many tracks / how many MB? (Affects free storage limits.)
- **K3.** Controls you need: play, pause, stop, next, seek, loop, volume, playlists, shuffle?
- **K4.** Do you want **multiple layers** at once (e.g., background music + rain ambience + one-shot sound effects like a door slam)?
- **K5.** Crossfade/fade-in/fade-out between tracks?
- **K6.** Should every player hear exactly the same moment of the track (synced), or is "starts within a second or two" fine?
- **K7.** Can players control their **own volume** / mute music locally? _[yes]_
- **K8.** Should players see the track name, or is it hidden?
- **K9.** Do you want **scenes/presets** (e.g., "Combate", "Cidade à noite", "Velvet Room") that switch music + ambience with one click?
- **K10.** Players who join late or refresh the page should start hearing the current track at the right position — agreed?
- **K11.** Browsers block autoplay until the user clicks once. Is a "Clique para entrar na sessão" button on players' screens acceptable?
- **K12.** Does the music need to keep playing when a player switches tab or their phone screen locks?
- **K13.** Do you also want it to play in a Discord voice channel (via a bot), or only in the web app?

## L. Shared cutscene player

- **L1.** What is a "cutscene" for you? (a) video files you upload, (b) YouTube videos, (c) image slideshows with text/narration, (d) animated text (like visual novel dialogue), (e) mix.
- **L2.** Should a cutscene take over the players' whole screen (fullscreen overlay) and block the sheet until it ends?
- **L3.** Can players skip/close it, or only the GM can?
- **L4.** Should the GM be able to pause/resume/seek it for everyone in sync?
- **L5.** Play to everyone or to selected players only?
- **L6.** Typical length and file size of a video? (Large videos on free hosting may be a problem — this decides storage.)
- **L7.** Should music automatically pause/duck when a cutscene with its own audio starts?
- **L8.** Do you want a library of cutscenes organized by session/chapter, with a "played already" mark?
- **L9.** Other "show to everyone" things: show an image (map, NPC portrait), a title card ("Capítulo 3 — ..."), a countdown timer, a fade to black?

## M. Other possible features (yes / no / later)

- **M1.** Party overview page for players (everyone's portrait + basic status).
- **M2.** Text chat inside the app.
- **M3.** Session log / campaign journal (what happened each session), editable by GM and/or players.
- **M4.** NPC codex/wiki that the GM reveals over time (players see only revealed NPCs/places).
- **M5.** Maps (image with tokens players can move)? Or definitely out of scope?
- **M6.** Character creation wizard (step by step with rules), or just a blank sheet?
- **M7.** Level-up assistant (shows what's gained on each level).
- **M8.** Export sheet to PDF / print.
- **M9.** Export/import as JSON (backup, or to move characters).
- **M10.** Discord integration (notifications, rolls posted to a channel).
- **M11.** In-game calendar/day tracker controlled by the GM.
- **M12.** Achievements/milestones, or anything fun specific to the campaign?
- **M13.** Anything you've seen in other tools (Roll20, Foundry, Owlbear Rodeo, D&D Beyond, Notion) that you liked or hated?

## N. Data, safety and maintenance

- **N1.** Do you have existing sheets (paper, Google Sheets, Docs) that need to be imported? In what format?
- **N2.** How important is backup? Automatic daily backup OK? _[yes]_
- **N3.** Should deleted characters/Personas go to a trash bin where they can be restored?
- **N4.** Any privacy concern with storing your friends' data (names, emails) in a cloud service?
- **N5.** After launch, who updates the rules/lists (classes, talents, spells) when you homebrew something new — you through an admin screen, or me editing code? _[admin screen for lists that change often]_
- **N6.** Is the ruleset still changing? (If yes, more things should be free text/editable lists instead of hard-coded rules.)

## O. Process

- **O1.** Do you want me to build it in phases (e.g., Phase 1 sheets + real-time, Phase 2 GM dashboard, Phase 3 music/cutscenes), testing with your group between phases? _[yes]_
- **O2.** Will your players test early versions, or only you until it's ready?
- **O3.** How should the plan be delivered: a document in this folder (`PLAN.md`), or a shared doc you can comment on?
- **O4.** Anything else I didn't ask that you already know you want — or definitely don't want?
