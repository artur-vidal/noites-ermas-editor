-- Phase 2: field-level saving, edit history and realtime for character sheets.

-- ---------------------------------------------------------------------------
-- jsonb_set that creates missing parent objects along the path.
-- Path elements are object keys, or array indexes for arrays.
-- ---------------------------------------------------------------------------
create function public.jsonb_set_deep(target jsonb, path text[], val jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  head text;
begin
  if coalesce(array_length(path, 1), 0) = 0 then
    return val;
  end if;
  if target is null or jsonb_typeof(target) not in ('object', 'array') then
    target := '{}'::jsonb;
  end if;
  head := path[1];
  return jsonb_set(
    target,
    array[head],
    public.jsonb_set_deep(target #> array[head], path[2:], val),
    true
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Edit history. Only the GM reads it. Rows are written by patch_character().
-- Consecutive edits of the same field by the same person within 2 minutes are merged,
-- so typing a paragraph becomes one entry instead of dozens.
-- ---------------------------------------------------------------------------
create table public.character_log (
  id            bigint generated always as identity primary key,
  character_id  uuid not null references public.characters (id) on delete cascade,
  user_id       uuid references public.profiles (id) on delete set null,
  path          text[] not null,
  old_value     jsonb,
  new_value     jsonb,
  at            timestamptz not null default now()
);

create index character_log_character_at_idx on public.character_log (character_id, at desc);

alter table public.character_log enable row level security;

create policy "character_log: gm reads"
  on public.character_log for select
  to authenticated
  using ((select public.is_gm()));

revoke all on public.character_log from anon;
revoke insert, update, delete on public.character_log from authenticated;

-- ---------------------------------------------------------------------------
-- patch_character: apply a batch of field changes atomically.
--   p_patches = [{ "path": ["ficha","identidade","personagem"], "value": "Akira" }, ...]
-- Each change is applied to the CURRENT stored document, so edits to different fields
-- never overwrite each other. Same field: last write wins.
-- ---------------------------------------------------------------------------
create function public.patch_character(p_id uuid, p_patches jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_owner   uuid;
  v_data    jsonb;
  v_patch   jsonb;
  v_path    text[];
  v_old     jsonb;
  v_new     jsonb;
  v_name    text;
  v_version integer;
  v_last_id bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_patches) <> 'array' then
    raise exception 'p_patches must be an array' using errcode = '22023';
  end if;

  select owner_id, data into v_owner, v_data
  from public.characters
  where id = p_id
  for update;

  if not found or (v_owner <> v_uid and not public.is_gm()) then
    raise exception 'character not found or not allowed' using errcode = '42501';
  end if;

  for v_patch in select * from jsonb_array_elements(p_patches) loop
    select array_agg(e) into v_path from jsonb_array_elements_text(v_patch -> 'path') as e;
    if coalesce(array_length(v_path, 1), 0) = 0 then
      raise exception 'empty path' using errcode = '22023';
    end if;

    v_old := v_data #> v_path;
    v_new := v_patch -> 'value';
    if v_old is not distinct from v_new then
      continue;
    end if;
    v_data := public.jsonb_set_deep(v_data, v_path, v_new);

    -- Merge with the previous log entry when it's the same person and field, recently.
    select id into v_last_id
    from public.character_log
    where character_id = p_id
    order by at desc, id desc
    limit 1;

    if v_last_id is not null and exists (
      select 1 from public.character_log
      where id = v_last_id and user_id = v_uid and path = v_path and at > now() - interval '2 minutes'
    ) then
      update public.character_log set new_value = v_new, at = now() where id = v_last_id;
    else
      insert into public.character_log (character_id, user_id, path, old_value, new_value)
      values (p_id, v_uid, v_path, v_old, v_new);
    end if;
  end loop;

  -- Keep the listing name in sync with the sheet.
  v_name := nullif(btrim(v_data #>> '{ficha,identidade,personagem}'), '');

  update public.characters
  set data = v_data,
      name = coalesce(left(v_name, 80), name)
  where id = p_id
  returning version into v_version;

  return v_version;
end;
$$;

revoke all on function public.patch_character(uuid, jsonb) from public, anon;
grant execute on function public.patch_character(uuid, jsonb) to authenticated;

-- All sheet edits go through patch_character (so every change is logged).
-- The GM keeps direct UPDATE for owner/name management.
drop policy "characters: update own or gm" on public.characters;

create policy "characters: gm updates"
  on public.characters for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

-- ---------------------------------------------------------------------------
-- Realtime: broadcast row changes (RLS still decides who receives them).
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.characters;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for portraits and Persona art.
-- Objects live under "<character_id>/<file>"; access follows the character's rules.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sheet-images', 'sheet-images', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create function public.can_access_character(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.characters c
    where c.id::text = p_id
      and (c.owner_id = (select auth.uid()) or public.is_gm())
  );
$$;

revoke all on function public.can_access_character(text) from public, anon;
grant execute on function public.can_access_character(text) to authenticated;

create policy "sheet-images: read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'sheet-images' and public.can_access_character((storage.foldername(name))[1]));

create policy "sheet-images: upload"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'sheet-images' and public.can_access_character((storage.foldername(name))[1]));

create policy "sheet-images: replace"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'sheet-images' and public.can_access_character((storage.foldername(name))[1]));

create policy "sheet-images: delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'sheet-images' and public.can_access_character((storage.foldername(name))[1]));
