-- Phase 6: combat tracker (initiative order, turns, enemy HP).
--
-- combat_entries holds everything (enemy HP, notes, hidden enemies) and only the GM sees it.
-- combat_state is the single shared row everyone reads: round, whose turn, and the public
-- order (no enemy HP, no hidden enemies), kept up to date by a trigger.

create table public.combat_state (
  id            integer primary key default 1 check (id = 1),
  active        boolean not null default false,
  round         integer not null default 0,
  -- Entry whose turn it is (null before the first turn).
  turn          uuid,
  -- [{ id, name, kind, character_id, init, defeated }] in turn order, visible entries only.
  public_order  jsonb not null default '[]'::jsonb,
  started_at    timestamptz,
  updated_at    timestamptz not null default now()
);

insert into public.combat_state (id) values (1);

alter table public.combat_state enable row level security;

create policy "combat_state: everyone reads"
  on public.combat_state for select
  to authenticated
  using (true);

create policy "combat_state: gm updates"
  on public.combat_state for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

revoke all on public.combat_state from anon;
revoke insert, delete on public.combat_state from authenticated;

create table public.combat_entries (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('pc', 'npc')),
  character_id  uuid references public.characters (id) on delete cascade,
  name          text not null default '' check (char_length(name) <= 80),
  -- Initiative total; null = not rolled yet.
  init          integer,
  -- Ties: higher AGI first, then a random tiebreak (the book's extra d6).
  agi           integer not null default 0,
  tie           double precision not null default random(),
  -- Enemies only (characters use their sheet).
  hp            integer,
  hp_max        integer,
  hidden        boolean not null default false,
  defeated      boolean not null default false,
  -- npc: { nivel, notas, status: [{ id, nome, rodadas }] } · pc: { sorteAntes }
  data          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  check ((kind = 'pc') = (character_id is not null))
);

create unique index combat_entries_one_per_character on public.combat_entries (character_id);

alter table public.combat_entries enable row level security;

create policy "combat_entries: gm only"
  on public.combat_entries for all
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

revoke all on public.combat_entries from anon;

-- ---------------------------------------------------------------------------
-- Rebuild the public order whenever entries change.
-- ---------------------------------------------------------------------------
create function public.refresh_combat_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.combat_state
  set public_order = coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', e.id, 'name', e.name, 'kind', e.kind, 'character_id', e.character_id,
                 'init', e.init, 'defeated', e.defeated)
               order by e.init desc nulls last, e.agi desc, e.tie desc)
        from public.combat_entries e
        where not e.hidden), '[]'::jsonb),
      updated_at = now()
  where id = 1;
  return null;
end;
$$;

create trigger combat_entries_refresh
  after insert or update or delete on public.combat_entries
  for each statement execute function public.refresh_combat_order();

create function public.touch_combat_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger combat_state_touch
  before update on public.combat_state
  for each row execute function public.touch_combat_state();

-- ---------------------------------------------------------------------------
-- An initiative roll from the dice roller fills that character's slot in the tracker
-- (only while a combat is running and the slot is still empty).
-- ---------------------------------------------------------------------------
create function public.combat_take_initiative()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'iniciativa' and new.character_id is not null
     and (select active from public.combat_state where id = 1) then
    update public.combat_entries
    set init = new.total
    where character_id = new.character_id and init is null;
  end if;
  return null;
end;
$$;

create trigger dice_rolls_initiative
  after insert on public.dice_rolls
  for each row execute function public.combat_take_initiative();

alter publication supabase_realtime add table public.combat_state;
alter publication supabase_realtime add table public.combat_entries;
