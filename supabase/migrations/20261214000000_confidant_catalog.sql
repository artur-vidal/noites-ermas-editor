-- Confidants are one shared list again (one per Major Arcana, with a name), while each
-- character keeps their own bond rank with each of them.
--   confidants             the catalog: arcana (0–21, unique) + nome. Everyone reads it.
--   character_confidants   a character's rank with the confidant of an Arcana.
-- Only the GM changes either. Moving a confidant to another Arcana moves the bonds with it.

create table public.confidants (
  id          uuid primary key default gen_random_uuid(),
  arcana      smallint not null unique check (arcana between 0 and 21),
  nome        text not null default '' check (char_length(nome) <= 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);

comment on table public.confidants is
  'The party''s confidants: at most one per Major Arcana (0–21). Bonds are per character.';

create trigger confidants_touch
  before update on public.confidants
  for each row execute function public.touch_confidant();

alter table public.confidants enable row level security;

create policy "confidants: everyone reads"
  on public.confidants for select
  to authenticated
  using (true);

create policy "confidants: gm inserts"
  on public.confidants for insert
  to authenticated
  with check ((select public.is_gm()));

create policy "confidants: gm updates"
  on public.confidants for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

create policy "confidants: gm deletes"
  on public.confidants for delete
  to authenticated
  using ((select public.is_gm()));

revoke all on public.confidants from anon;

-- The catalog starts with every Arcana some character had; the name is the one most
-- characters used (ties: alphabetical), empty names only when nobody named it.
insert into public.confidants (arcana, nome)
select arcana,
       coalesce(
         (select c2.nome from public.character_confidants c2
           where c2.arcana = c.arcana and c2.nome <> ''
           group by c2.nome order by count(*) desc, c2.nome limit 1),
         '')
from public.character_confidants c
group by arcana;

-- character_confidants.nome is no longer used (the name lives in confidants). It stays until
-- the app that reads it is gone from production, so this migration can ship before the code.
comment on column public.character_confidants.nome is 'Unused: see confidants.nome.';
alter table public.character_confidants
  add constraint character_confidants_arcana_fkey
  foreign key (arcana) references public.confidants (arcana)
  on update cascade on delete cascade;

comment on table public.character_confidants is
  'A character''s bond rank (0–100) with the confidant of an Arcana (see confidants).';

-- A revealed Confidant NPC names its Arcana's confidant when that one is still empty, and a
-- rename follows when the confidant had the old name.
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
    update public.confidants
       set nome = new.nome
     where arcana = new.arcana
       and (nome = '' or nome = previous)
       and nome is distinct from new.nome;
  end if;
  return new;
end;
$$;

alter publication supabase_realtime add table public.confidants;
alter table public.confidants replica identity full;
