-- Media: only the GM changes the library and playback; players see only what is on a
-- channel (or a sound effect), so the GM's upcoming cutscenes and tracks stay secret.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

select is((select count(*)::int from public.playback_state), 3, 'one playback row per channel');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.media_assets (id, kind, title, storage_path) values
    ('00000000-0000-0000-0000-0000000000f1', 'music', 'Tema', 'music/test-tema.mp3'),
    ('00000000-0000-0000-0000-0000000000f2', 'video', 'Cutscene secreta', 'video/test-segredo.mp4'),
    ('00000000-0000-0000-0000-0000000000f3', 'sfx', 'Porta', 'sfx/test-porta.mp3')$$,
  'the GM adds media');
select lives_ok(
  $$update public.playback_state set asset_id = '00000000-0000-0000-0000-0000000000f1', status = 'preparing' where channel = 'music'$$,
  'the GM controls playback');
select is(
  (select count(*)::int from public.set_playback(
    (select jsonb_agg(to_jsonb(p) || case p.channel
       when 'music' then '{"status":"playing","fade_in_ms":3000}'::jsonb
       else '{"status":"idle"}'::jsonb end)
     from public.playback_state p where p.channel in ('music', 'ambience')))),
  2, 'the GM changes several channels in one call');
select is(
  (select fade_in_ms from public.playback_state where channel = 'music'), 3000,
  'set_playback writes the given values');
select cmp_ok(
  (select rev from public.playback_state where channel = 'music'), '>=', 2::bigint,
  'every change bumps the revision');
select cmp_ok((select public.server_time()), '>', 1.7e12::double precision, 'server_time returns epoch ms');

-- Player v2: library order, item range, queue.
insert into public.media_assets (id, kind, title, storage_path) values
  ('00000000-0000-0000-0000-0000000000f4', 'music', 'Próxima', 'music/test-proxima.mp3'),
  ('00000000-0000-0000-0000-0000000000f5', 'music', 'Depois', 'music/test-depois.mp3');
select public.reorder_media(array[
  '00000000-0000-0000-0000-0000000000f5',
  '00000000-0000-0000-0000-0000000000f1',
  '00000000-0000-0000-0000-0000000000f4']::uuid[]);
select is(
  (select array_agg(title order by sort_order) from public.media_assets where kind = 'music'),
  array['Depois', 'Tema', 'Próxima'], 'the GM reorders a library in one call');
select lives_ok(
  $$update public.media_assets set start_ms = 250 where title = 'Tema'$$,
  'the GM sets a track''s start (Início)');
select throws_ok(
  $$update public.media_assets set start_ms = -1 where title = 'Tema'$$,
  '23514', null, 'the start is never negative');
select lives_ok(
  $$update public.media_assets set end_ms = 9000 where title = 'Tema'$$,
  'the GM sets a track''s end (Fim)');
select throws_ok(
  $$update public.media_assets set end_ms = 100 where title = 'Tema'$$,
  '23514', null, 'the end always comes after the start');
-- Folders of the music library (GM only).
insert into public.media_folders (id, name, sort_order) values
  ('00000000-0000-0000-0000-0000000000d1', 'Batalhas', 0);
update public.media_assets set folder_id = '00000000-0000-0000-0000-0000000000d1'
where title = 'Depois';
select public.reorder_media_root(
  '[{"id":"00000000-0000-0000-0000-0000000000f1","folder":false},{"id":"00000000-0000-0000-0000-0000000000d1","folder":true}]');
select is(
  (select array[(select sort_order from public.media_assets where title = 'Tema'),
                (select sort_order from public.media_folders where name = 'Batalhas')]),
  array[0, 1], 'the root order covers folders and loose tracks together');
select throws_ok(
  $$insert into public.media_folders (name) values ('   ')$$,
  '23514', null, 'a folder needs a name');
select public.set_playback(
  '[{"channel":"music","asset_id":"00000000-0000-0000-0000-0000000000f1","status":"playing","offset_ms":0,"loop":false,"volume":1,"fade_in_ms":0,"fade_out_ms":0,"transition":"crossfade","from_ms":1000,"to_ms":9000,"loop_mode":"off","queue":[{"id":"q1","asset_id":"00000000-0000-0000-0000-0000000000f4","from_ms":null,"to_ms":null},{"id":"q2","asset_id":"00000000-0000-0000-0000-0000000000f5","from_ms":null,"to_ms":null}]}]');
select is(
  (select array[from_ms, to_ms] from public.playback_state where channel = 'music'),
  array[1000, 9000]::double precision[], 'set_playback writes the item range');
select public.set_playback(
  '[{"channel":"music","asset_id":"00000000-0000-0000-0000-0000000000f1","status":"playing","offset_ms":0,"loop":false,"volume":1,"fade_in_ms":0,"fade_out_ms":0,"transition":"crossfade"}]');
select is(
  (select array[from_ms, to_ms] from public.playback_state where channel = 'music'),
  array[1000, 9000]::double precision[], 'rows without the new fields (older clients) keep them');
select is(
  (select jsonb_array_length(queue) from public.playback_state where channel = 'music'), 2,
  'and keep the queue');
select public.set_playback(
  '[{"channel":"music","asset_id":"00000000-0000-0000-0000-0000000000f1","status":"playing","offset_ms":0,"loop":false,"volume":1,"fade_in_ms":0,"fade_out_ms":0,"transition":"crossfade","from_ms":null,"to_ms":null}]');
select ok(
  (select from_ms is null and to_ms is null from public.playback_state where channel = 'music'),
  'an explicit null clears the range (back to the whole track)');
select throws_ok(
  $$update public.playback_state set loop_mode = 'sometimes' where channel = 'music'$$,
  '23514', null, 'the loop mode is one of three');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select status from public.playback_state where channel = 'music'), 'playing', 'players read playback');
update public.playback_state set status = 'idle' where channel = 'music';
select public.set_playback('[{"channel":"music","status":"idle","offset_ms":0,"loop":true,"volume":1,"fade_in_ms":0,"fade_out_ms":0,"transition":"crossfade"}]');
select is((select status from public.playback_state where channel = 'music'), 'playing', 'players cannot change playback');
select throws_ok(
  $$insert into public.media_assets (kind, title, storage_path) values ('sfx', 'x', 'sfx/test-x.mp3')$$,
  '42501', null, 'players cannot add media');
select ok(exists(select 1 from public.media_assets where title = 'Tema'), 'players see what is on a channel');
select ok(exists(select 1 from public.media_assets where title = 'Porta'), 'and the sound effects');
select ok(not exists(select 1 from public.media_assets where title = 'Cutscene secreta'),
  'but not the GM''s upcoming cutscene');
select ok(public.can_download_media('music/test-tema.mp3'), 'players download what is playing');
select ok(not public.can_download_media('video/test-segredo.mp4'), 'but not the cutscene file');
select ok(exists(select 1 from public.media_assets where title = 'Próxima'),
  'players see the queue''s next track (to preload it)');
select ok(not exists(select 1 from public.media_assets where title = 'Depois'),
  'but not the rest of the queue');
reset role;
update public.playback_state set queue_current = 'q1' where channel = 'music';
set local role authenticated;
select ok(exists(select 1 from public.media_assets where title = 'Depois'),
  'the queue stays a playlist: the item after the one playing is the next');
select ok(not exists(select 1 from public.media_assets where title = 'Próxima'),
  'and the one playing (its track not on the channel) stays hidden');
reset role;
update public.playback_state set queue_current = 'q2', loop_mode = 'queue' where channel = 'music';
set local role authenticated;
select ok(exists(select 1 from public.media_assets where title = 'Próxima'),
  'after the last item, repeating the queue: the first is next');
select is((select count(*)::int from public.media_folders), 0, 'players see no folders');
select throws_ok(
  $$insert into public.media_folders (name) values ('Minha')$$,
  '42501', null, 'players cannot make folders');
select public.reorder_media(array['00000000-0000-0000-0000-0000000000f4']::uuid[]);
select is((select sort_order from public.media_assets where title = 'Próxima'), 2,
  'players cannot reorder the library');

reset role;
delete from public.media_folders where name = 'Batalhas';
select ok(
  (select folder_id is null from public.media_assets where title = 'Depois'),
  'deleting a folder leaves its tracks in the root');
set local role anon;
select throws_ok('select count(*) from public.playback_state', '42501', null, 'anon cannot read playback');

select * from finish();
rollback;
