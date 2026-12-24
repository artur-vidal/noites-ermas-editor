-- Three small changes:
--   1. PR (and PR por bloco) join level and EXP: only the GM changes them.
--   2. Handouts get a third layout, "estatico": just the image, centred, no text. The title
--      stays required and works as the GM's label for it.
--   3. usage_report(): what the project is using (database and storage), for the GM's
--      Administração page, so the free plan's limits don't come as a surprise.

-- 1. -------------------------------------------------------------------------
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

  -- Level, EXP and PR: only the GM changes them (whatever path the change came through).
  if not public.is_gm() then
    foreach v_locked slice 1 in array array[
      array['ficha', 'identidade', 'nivel'],
      array['informacoes', 'progresso', 'exp'],
      array['informacoes', 'progresso', 'pr'],
      array['informacoes', 'progresso', 'prPorBloco']
    ] loop
      if coalesce(v_data #> v_locked, 'null') is distinct from coalesce(v_before #> v_locked, 'null') then
        raise exception 'Só o mestre altera o nível, a EXP e o PR.' using errcode = '42501';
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

-- 2. -------------------------------------------------------------------------
alter table public.handouts drop constraint handouts_modo_check;
alter table public.handouts
  add constraint handouts_modo_check check (modo in ('item', 'ser', 'estatico'));

-- 3. -------------------------------------------------------------------------
-- One call, GM only. Sizes in bytes.
--   database_bytes   the whole database (what the plan's database limit counts)
--   tables           the 10 largest tables, any schema: { schema, name, bytes, rows } (rows is
--                    Postgres's estimate)
--   buckets          every storage bucket: { id, files, bytes, file_limit }
--   largest_files    the 10 largest stored files: { bucket, name, bytes, created_at }
create function public.usage_report()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_gm() then
    raise exception 'only the GM' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'database_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'tables', coalesce((
      select jsonb_agg(t order by t.bytes desc)
      from (
        select n.nspname as schema,
               c.relname as name,
               pg_catalog.pg_total_relation_size(c.oid) as bytes,
               greatest(c.reltuples, 0)::bigint as rows
        from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('r', 'p', 'm')
          and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
          and not c.relispartition
        order by pg_catalog.pg_total_relation_size(c.oid) desc
        limit 10
      ) t
    ), '[]'::jsonb),
    'buckets', coalesce((
      select jsonb_agg(b order by b.bytes desc)
      from (
        select bk.id,
               count(o.id) as files,
               coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes,
               bk.file_size_limit as file_limit
        from storage.buckets bk
        left join storage.objects o on o.bucket_id = bk.id
        group by bk.id, bk.file_size_limit
      ) b
    ), '[]'::jsonb),
    'largest_files', coalesce((
      select jsonb_agg(f order by f.bytes desc)
      from (
        select o.bucket_id as bucket,
               o.name,
               (o.metadata ->> 'size')::bigint as bytes,
               o.created_at
        from storage.objects o
        where o.metadata ? 'size'
        order by (o.metadata ->> 'size')::bigint desc
        limit 10
      ) f
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.usage_report() from public, anon;
grant execute on function public.usage_report() to authenticated;
