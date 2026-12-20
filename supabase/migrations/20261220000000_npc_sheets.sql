-- NPC sheets: the GM's own sheets for active NPCs, on the same table and engine as the
-- players' sheets (live saving, history, class, Personas, dice).
--
--   kind    'pc' (a player's sheet, the default) or 'npc' (the GM's).
--   npc_id  optional link to an NPC of the codex (one sheet per NPC).
--
-- Players never see an NPC sheet: it is always owned by a GM, and the read rules below also
-- refuse it to a non-GM owner (in case a GM account is ever demoted).

alter table public.characters
  add column kind text not null default 'pc' check (kind in ('pc', 'npc')),
  add column npc_id uuid references public.npcs (id) on delete set null,
  add constraint characters_npc_link_needs_npc_sheet check (npc_id is null or kind = 'npc');

create unique index characters_one_sheet_per_npc on public.characters (npc_id)
  where npc_id is not null;

-- An NPC sheet always belongs to a GM.
create function public.guard_npc_sheet_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'npc' and not exists (
    select 1 from public.profiles p where p.id = new.owner_id and p.role = 'gm'
  ) then
    raise exception 'Fichas de NPC pertencem ao mestre.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_npc_sheet_owner() from public, anon, authenticated;

create trigger characters_guard_npc_owner
  before insert or update of kind, owner_id on public.characters
  for each row execute function public.guard_npc_sheet_owner();

-- Reading: the owner sees their PLAYER sheet; the GM sees everything.
drop policy "characters: read own or gm" on public.characters;

create policy "characters: read own or gm"
  on public.characters for select
  to authenticated
  using ((owner_id = (select auth.uid()) and kind = 'pc') or (select public.is_gm()));

-- Images and the live sheet topic follow the same rule.
create or replace function public.can_access_character(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.characters c
    where c.id::text = p_id
      and ((c.owner_id = (select auth.uid()) and c.kind = 'pc') or public.is_gm())
  );
$$;

-- The GM's party topic is about the players' sheets: NPC sheets stay off it (their changes
-- would only make the party view reload). A sheet turning into an NPC sheet (or back) is
-- still announced, so the party drops (or picks up) the row.
create or replace function public.broadcast_character_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patches jsonb := nullif(current_setting('app.sheet_patches', true), '')::jsonb;
  v_msg     jsonb;
begin
  if tg_op = 'UPDATE' then
    v_msg := jsonb_build_object('id', new.id, 'version', new.version, 'by', new.updated_by);
    if v_patches is not null then
      v_msg := v_msg || jsonb_build_object('patches', v_patches);
    else
      v_msg := v_msg || jsonb_build_object('reload', true);
    end if;
    perform realtime.send(v_msg, 'change', 'character:' || new.id::text, true);
    if new.kind is distinct from old.kind then
      perform realtime.send(jsonb_build_object('id', new.id, 'op', 'kind'), 'change', 'party', true);
    elsif new.kind = 'pc' then
      perform realtime.send(v_msg, 'change', 'party', true);
    end if;
  elsif tg_op = 'INSERT' then
    if new.kind = 'pc' then
      perform realtime.send(jsonb_build_object('id', new.id, 'op', 'insert'), 'change', 'party', true);
    end if;
  elsif old.kind = 'pc' then
    perform realtime.send(jsonb_build_object('id', old.id, 'op', 'delete'), 'change', 'party', true);
  end if;
  return null;
end;
$$;
