-- Only the GM changes a character's level (Nível) and EXP. Players' patches that would change
-- them are refused (the whole batch, so nothing is half-applied).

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

