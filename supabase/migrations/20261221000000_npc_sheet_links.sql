-- NPC sheets serve several NPCs: one sheet can be used by many NPCs of the codex (say, a gang
-- that shares one sheet), and each NPC uses at most one sheet.
--
-- The link moves from characters.npc_id (one NPC per sheet) to its own GM-only table. Players
-- read the revealed NPCs, and whether the GM keeps a sheet for one of them is a game secret.
--
-- characters.npc_id is left in place, unused, so the site still running the previous code
-- keeps loading sheets until the new code is out. A later migration drops it.

create table public.npc_sheet_links (
  npc_id        uuid primary key references public.npcs (id) on delete cascade,
  character_id  uuid not null references public.characters (id) on delete cascade,
  created_at    timestamptz not null default now()
);

create index npc_sheet_links_character on public.npc_sheet_links (character_id);

alter table public.npc_sheet_links enable row level security;

create policy "npc_sheet_links: gm only"
  on public.npc_sheet_links for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.npc_sheet_links from anon;

-- Only NPC sheets are linked to NPCs.
create function public.guard_npc_sheet_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.characters c where c.id = new.character_id and c.kind = 'npc'
  ) then
    raise exception 'Só fichas de NPC se ligam a NPCs.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_npc_sheet_link() from public, anon, authenticated;

create trigger npc_sheet_links_guard
  before insert or update on public.npc_sheet_links
  for each row execute function public.guard_npc_sheet_link();

-- A sheet that stops being an NPC sheet loses its NPCs.
create function public.drop_npc_sheet_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.npc_sheet_links where character_id = new.id;
  return null;
end;
$$;

revoke all on function public.drop_npc_sheet_links() from public, anon, authenticated;

create trigger characters_drop_npc_links
  after update of kind on public.characters
  for each row when (old.kind = 'npc' and new.kind <> 'npc')
  execute function public.drop_npc_sheet_links();

-- The links made so far.
insert into public.npc_sheet_links (npc_id, character_id)
  select npc_id, id from public.characters where npc_id is not null and kind = 'npc';

comment on column public.characters.npc_id is
  'Superseded by npc_sheet_links (one sheet, many NPCs). Unused; dropped by a later migration.';
