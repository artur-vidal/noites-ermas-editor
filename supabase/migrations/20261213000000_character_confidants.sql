-- Confidants per character: each character has their own bonds (one per Arcana), instead of
-- one shared row per Arcana for the whole party. What the shared table had is copied to every
-- character, then the shared table goes away.
-- The owner of a character (and the GM) can read its confidants; only the GM changes them.

create table public.character_confidants (
  id            uuid primary key default gen_random_uuid(),
  character_id  uuid not null references public.characters (id) on delete cascade,
  arcana        smallint not null check (arcana between 0 and 21),
  nome          text not null default '' check (char_length(nome) <= 80),
  rank          smallint not null default 0 check (rank between 0 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles (id) on delete set null,
  unique (character_id, arcana)
);

comment on table public.character_confidants is
  'A character''s confidants: at most one per Major Arcana (0–21), with the bond rank (0–100).';

create trigger character_confidants_touch
  before update on public.character_confidants
  for each row execute function public.touch_confidant();

alter table public.character_confidants enable row level security;

create policy "character_confidants: owner or gm reads"
  on public.character_confidants for select
  to authenticated
  using (
    (select public.is_gm())
    or exists (
      select 1 from public.characters c
      where c.id = character_id and c.owner_id = (select auth.uid())
    )
  );

create policy "character_confidants: gm inserts"
  on public.character_confidants for insert
  to authenticated
  with check ((select public.is_gm()));

create policy "character_confidants: gm updates"
  on public.character_confidants for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

create policy "character_confidants: gm deletes"
  on public.character_confidants for delete
  to authenticated
  using ((select public.is_gm()));

revoke all on public.character_confidants from anon;

-- Keep what the party had: every character starts with the shared confidants.
insert into public.character_confidants (character_id, arcana, nome, rank)
select c.id, f.arcana, f.nome, coalesce(f.rank, 0)
from public.characters c
cross join public.confidants f
where f.nome <> '' or f.rank is not null;

-- A revealed Confidant NPC names the rows of its Arcana that are still empty, and a rename
-- follows to the rows that had the old name (rows the GM named differently stay as they are).
create or replace function public.npc_sync_confidant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text := '';
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    previous := old.nome;
  end if;
  if new.confidente and not new.oculto then
    update public.character_confidants
       set nome = new.nome
     where arcana = new.arcana
       and (nome = '' or nome = previous)
       and nome is distinct from new.nome;
  end if;
  return new;
end;
$$;

drop table public.confidants;

alter publication supabase_realtime add table public.character_confidants;
-- Deletes carry the whole row, so live views know which character lost a confidant.
alter table public.character_confidants replica identity full;
