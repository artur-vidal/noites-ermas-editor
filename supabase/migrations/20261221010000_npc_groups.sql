-- An NPC can be in several groups ("Escola", "Clube de Teatro"…): `grupos` replaces `grupo`.
--
-- `grupo` stays for now so the site still running the previous code keeps working until the
-- new code is out. A trigger keeps the two in step meanwhile: the old site sees the first
-- group, and a group set from the old site becomes the whole list. A later migration drops
-- `grupo` and the trigger.

create function public.npc_groups_ok(g text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(g) <= 12
    and not exists (select 1 from unnest(g) x where char_length(x) not between 1 and 40);
$$;

alter table public.npcs
  add column grupos text[] not null default '{}'
    constraint npcs_grupos_ok check (public.npc_groups_ok(grupos));

update public.npcs set grupos = array[btrim(grupo)] where btrim(grupo) <> '';

create function public.npc_sync_grupo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.grupo is distinct from old.grupo
     and new.grupos is not distinct from old.grupos then
    -- Edited from the old site.
    new.grupos := case when btrim(new.grupo) = '' then '{}' else array[btrim(new.grupo)] end;
  elsif tg_op = 'INSERT' and new.grupos = '{}' and btrim(new.grupo) <> '' then
    new.grupos := array[btrim(new.grupo)];
  else
    new.grupo := coalesce(new.grupos[1], '');
  end if;
  return new;
end;
$$;

create trigger npcs_sync_grupo
  before insert or update on public.npcs
  for each row execute function public.npc_sync_grupo();

comment on column public.npcs.grupo is
  'Superseded by grupos (an NPC in several groups). Kept in step by npcs_sync_grupo; dropped later.';
