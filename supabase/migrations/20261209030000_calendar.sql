-- Phase 6: in-game calendar. Current day/period and marked days for everyone; the GM's notes
-- per day and per period are GM-only.

create table public.calendar_state (
  id          integer primary key default 1 check (id = 1),
  -- The in-game "today". The campaign starts in January 2024.
  hoje        date default '2024-01-01',
  periodo     text not null default 'manha'
              check (periodo in ('madrugada', 'manha', 'almoco', 'tarde', 'apos_escola', 'noite')),
  updated_at  timestamptz not null default now()
);

insert into public.calendar_state (id, hoje, periodo) values (1, '2024-01-01', 'manha');

alter table public.calendar_state enable row level security;

create policy "calendar_state: everyone reads"
  on public.calendar_state for select to authenticated using (true);

create policy "calendar_state: gm updates"
  on public.calendar_state for update to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.calendar_state from anon;
revoke insert, delete on public.calendar_state from authenticated;

-- Marked days (events, deadlines, holidays…). Hidden ones only for the GM.
create table public.calendar_marks (
  id          uuid primary key default gen_random_uuid(),
  dia         date not null,
  titulo      text not null check (char_length(titulo) between 1 and 80),
  descricao   text not null default '' check (char_length(descricao) <= 1000),
  cor         text not null default 'verde'
              check (cor in ('verde', 'azul', 'amarelo', 'vermelho', 'roxo')),
  oculta      boolean not null default false,
  created_at  timestamptz not null default now()
);

create index calendar_marks_dia_idx on public.calendar_marks (dia);

alter table public.calendar_marks enable row level security;

create policy "calendar_marks: read visible or gm"
  on public.calendar_marks for select to authenticated
  using (not oculta or (select public.is_gm()));

create policy "calendar_marks: gm writes"
  on public.calendar_marks for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.calendar_marks from anon;

-- The GM's notes: what happened on a day (periodo = 'dia') or in one of the day's four blocks
-- (Madrugada, Manhã, Tarde, Noite). Time itself moves through the six scene periods.
create table public.calendar_notes (
  dia         date not null,
  periodo     text not null
              check (periodo in ('dia', 'madrugada', 'manha', 'tarde', 'noite')),
  texto       text not null default '' check (char_length(texto) <= 20000),
  updated_at  timestamptz not null default now(),
  primary key (dia, periodo)
);

alter table public.calendar_notes enable row level security;

create policy "calendar_notes: gm only"
  on public.calendar_notes for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.calendar_notes from anon;

alter publication supabase_realtime add table public.calendar_state;
alter publication supabase_realtime add table public.calendar_marks;
