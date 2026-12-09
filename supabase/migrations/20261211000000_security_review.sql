-- Security & performance review.
--
-- 1. Media library: players only see what is (or was last) loaded on a playback channel, plus
--    sound effects (preloaded so they play instantly). Before, any player could list every
--    music track and cutscene the GM had uploaded, and download them, ahead of time.
-- 2. Realtime "presenca" and "midia" channels become private: only logged-in users join them,
--    and only the GM broadcasts (sound effects). Before, anyone holding the site's public key
--    could listen to who is online and on which page, and players could fire sound effects.
-- 3. Two indexes for tables that grow over the campaign.

-- 1. Media -------------------------------------------------------------------------------

create function public.media_visible(p_asset uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm()
      or p_kind = 'sfx'
      or exists (select 1 from public.playback_state p where p.asset_id = p_asset);
$$;

revoke all on function public.media_visible(uuid, text) from public, anon;
grant execute on function public.media_visible(uuid, text) to authenticated;

drop policy "media_assets: everyone reads" on public.media_assets;

create policy "media_assets: gm, sfx or on a channel"
  on public.media_assets for select to authenticated
  using (public.media_visible(id, kind));

create function public.can_download_media(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm() or exists (
    select 1 from public.media_assets a
    where a.storage_path = p_path and public.media_visible(a.id, a.kind)
  );
$$;

revoke all on function public.can_download_media(text) from public, anon;
grant execute on function public.can_download_media(text) to authenticated;

drop policy "media: logged-in users read" on storage.objects;

create policy "media: gm, sfx or on a channel"
  on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.can_download_media(name));

-- 2. Private realtime channels -------------------------------------------------------------

create policy "realtime: logged-in users listen"
  on realtime.messages for select to authenticated
  using ((select realtime.topic()) in ('presenca', 'midia'));

create policy "realtime: presence for all, broadcasts by the gm"
  on realtime.messages for insert to authenticated
  with check (
    (select realtime.topic()) in ('presenca', 'midia')
    and (extension = 'presence' or (select public.is_gm()))
  );

-- 3. Indexes -------------------------------------------------------------------------------

-- Deleting a sheet cascades over its rolls.
create index dice_rolls_character_idx on public.dice_rolls (character_id);
-- The GM's history page sorts the whole log by time.
create index character_log_at_idx on public.character_log (at desc);
