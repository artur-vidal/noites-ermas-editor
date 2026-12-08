-- Media: everyone reads, only the GM changes the library and playback.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

select is((select count(*)::int from public.playback_state), 3, 'one playback row per channel');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.media_assets (id, kind, title, storage_path) values
    ('00000000-0000-0000-0000-0000000000f1', 'music', 'Tema', 'music/test-tema.mp3')$$,
  'the GM adds media');
select lives_ok(
  $$update public.playback_state set asset_id = '00000000-0000-0000-0000-0000000000f1', status = 'preparing' where channel = 'music'$$,
  'the GM controls playback');
select cmp_ok((select public.server_time()), '>', 1.7e12::double precision, 'server_time returns epoch ms');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select status from public.playback_state where channel = 'music'), 'preparing', 'players read playback');
update public.playback_state set status = 'idle' where channel = 'music';
select is((select status from public.playback_state where channel = 'music'), 'preparing', 'players cannot change playback');
select throws_ok(
  $$insert into public.media_assets (kind, title, storage_path) values ('sfx', 'x', 'sfx/test-x.mp3')$$,
  '42501', null, 'players cannot add media');

reset role;
set local role anon;
select throws_ok('select count(*) from public.playback_state', '42501', null, 'anon cannot read playback');

select * from finish();
rollback;
