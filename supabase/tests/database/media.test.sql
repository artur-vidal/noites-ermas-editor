-- Media: only the GM changes the library and playback; players see only what is on a
-- channel (or a sound effect), so the GM's upcoming cutscenes and tracks stay secret.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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

reset role;
set local role anon;
select throws_ok('select count(*) from public.playback_state', '42501', null, 'anon cannot read playback');

select * from finish();
rollback;
