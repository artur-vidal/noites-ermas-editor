-- Live sheet updates carry the change, not the sheet.
--
-- With the characters table in the realtime publication, every save (every pause while typing)
-- sent the WHOLE row (~30 kB, growing with personas and spells) to the GM and back to the owner.
-- Now a trigger broadcasts a small message instead, on private topics:
--   character:<id>  the sheet's owner and the GM   { id, version, by, patches } or { …, reload }
--   party           the GM only                    the same, plus { id, op: insert | delete }
-- Saves through patch_character() carry their batch of changes; any other update (the GM
-- renaming, a backup restore) says "reload". Clients apply a batch only on top of the version
-- right before it and reload the row on any gap.

-- 1. patch_character hands its batch to the trigger (transaction-local setting).
create or replace function public.patch_character(p_id uuid, p_patches jsonb)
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
  v_before  jsonb;
  v_locked  text[];
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_patches) <> 'array' then
    raise exception 'p_patches must be an array' using errcode = '22023';
  end if;
  if octet_length(p_patches::text) > 65536 then
    raise exception 'patch too large' using errcode = '22023';
  end if;

  select owner_id, data into v_owner, v_data
  from public.characters
  where id = p_id
  for update;

  if not found or (v_owner <> v_uid and not public.is_gm()) then
    raise exception 'character not found or not allowed' using errcode = '42501';
  end if;

  v_before := v_data;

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

  -- Level and EXP: only the GM changes them (whatever path the change came through).
  if not public.is_gm() then
    foreach v_locked slice 1 in array array[
      array['ficha', 'identidade', 'nivel'],
      array['informacoes', 'progresso', 'exp']
    ] loop
      if coalesce(v_data #> v_locked, 'null') is distinct from coalesce(v_before #> v_locked, 'null') then
        raise exception 'Só o mestre altera o nível e a EXP.' using errcode = '42501';
      end if;
    end loop;
  end if;

  if octet_length(v_data::text) > 524288 then
    raise exception 'sheet too large' using errcode = '22023';
  end if;

  -- Keep the listing name in sync with the sheet.
  v_name := nullif(btrim(v_data #>> '{ficha,identidade,personagem}'), '');

  -- The live update carries just this batch (see broadcast_character_change), not the sheet.
  perform set_config('app.sheet_patches', p_patches::text, true);
  update public.characters
  set data = v_data,
      name = coalesce(left(v_name, 80), name)
  where id = p_id
  returning version into v_version;
  perform set_config('app.sheet_patches', '', true);

  return v_version;
end;
$$;


-- 2. The broadcast.
create function public.broadcast_character_change()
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
    perform realtime.send(v_msg, 'change', 'party', true);
  elsif tg_op = 'INSERT' then
    perform realtime.send(jsonb_build_object('id', new.id, 'op', 'insert'), 'change', 'party', true);
  else
    perform realtime.send(jsonb_build_object('id', old.id, 'op', 'delete'), 'change', 'party', true);
  end if;
  return null;
end;
$$;

revoke all on function public.broadcast_character_change() from public, anon, authenticated;

create trigger characters_broadcast
  after insert or update or delete on public.characters
  for each row execute function public.broadcast_character_change();

-- 3. Who may listen: a sheet's topic, its owner and the GM; the party topic, the GM.
create policy "realtime: sheet changes"
  on realtime.messages for select to authenticated
  using (
    ((select realtime.topic()) like 'character:%'
      and public.can_access_character(split_part((select realtime.topic()), ':', 2)))
    or ((select realtime.topic()) = 'party' and (select public.is_gm()))
  );

-- 4. No more whole-row updates over realtime.
alter publication supabase_realtime drop table public.characters;
