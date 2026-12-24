-- Field-level saving, edit history and image storage rules.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bruno@noites-ermas.local',  '{"username":"bruno"}');
update public.profiles set role = 'gm' where username = 'mestre';

insert into public.characters (id, owner_id) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-00000000bbbb', '00000000-0000-0000-0000-0000000000c1');

-- jsonb_set_deep
select is(public.jsonb_set_deep('{}', '{a,b,c}', '1'), '{"a":{"b":{"c":1}}}'::jsonb,
  'jsonb_set_deep creates missing parents');
select is(public.jsonb_set_deep('{"a":[{"n":1},{"n":2}]}', '{a,1,n}', '5'), '{"a":[{"n":1},{"n":5}]}'::jsonb,
  'jsonb_set_deep updates array elements by index');
select is(public.jsonb_set_deep('{"a":{"x":1}}', '{a,y}', '2'), '{"a":{"x":1,"y":2}}'::jsonb,
  'jsonb_set_deep keeps sibling keys');

-- ----- Ana edits her sheet -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
  '[{"path":["ficha","identidade","personagem"],"value":"Akira"},
    {"path":["ficha","combate","VIT","base"],"value":3}]');
select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
  '[{"path":["ficha","combate","AGI","base"],"value":4}]');

select is((select data #> '{ficha,combate}' from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  '{"VIT":{"base":3},"AGI":{"base":4}}'::jsonb, 'separate patches to different fields both survive');
select is((select name from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  'Akira', 'character name follows ficha.identidade.personagem');

-- Typing the same field repeatedly merges into one history entry.
select public.patch_character('00000000-0000-0000-0000-00000000aaaa', '[{"path":["bio"],"value":"O"}]');
select public.patch_character('00000000-0000-0000-0000-00000000aaaa', '[{"path":["bio"],"value":"Olá"}]');
select public.patch_character('00000000-0000-0000-0000-00000000aaaa', '[{"path":["bio"],"value":"Olá!"}]');

select is((select count(*)::int from public.character_log), 0, 'players cannot read the history');
select throws_ok(
  $$insert into public.character_log (character_id, path) values ('00000000-0000-0000-0000-00000000aaaa', '{x}')$$,
  '42501', null, 'players cannot write history directly');
select is((select count(*)::int from public.characters where data ? 'x'), 0,
  'unchanged values are not re-saved');

update public.characters set data = '{}' where id = '00000000-0000-0000-0000-00000000aaaa';
-- Level and EXP: GM only, whichever path the change comes through; the batch is refused whole.
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
    '[{"path":["ficha","identidade","nivel"],"value":5}]')$$,
  '42501', 'Só o mestre altera o nível, a EXP e o PR.', 'players cannot change their level');
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
    '[{"path":["informacoes","progresso","pr"],"value":999}]')$$,
  '42501', null, 'nor their PR');
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
    '[{"path":["informacoes","progresso","prPorBloco"],"value":50}]')$$,
  '42501', null, 'nor their PR per block');
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
    '[{"path":["ficha","identidade","personagem"],"value":"Ren"},
      {"path":["informacoes"],"value":{"progresso":{"exp":900}}}]')$$,
  '42501', null, 'nor their EXP, not even by replacing a parent object');
select is((select data #>> '{ficha,identidade,personagem}' from public.characters
  where id = '00000000-0000-0000-0000-00000000aaaa'), 'Akira',
  'a refused batch changes nothing');
select lives_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000aaaa',
    '[{"path":["ficha","identidade"],"value":{"personagem":"Akira","jogador":"Ana"}}]')$$,
  'replacing a parent that keeps level and EXP as they are is fine');

reset role;
select isnt((select data from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  '{}'::jsonb, 'players cannot bypass patch_character with a direct UPDATE');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from public.character_log where path = '{bio}'), 1,
  'consecutive edits of one field are merged into one history entry');
select is((select old_value from public.character_log where path = '{bio}'), null,
  'the merged entry keeps the original old value');
select is((select new_value from public.character_log where path = '{bio}'), '"Olá!"'::jsonb,
  'and the latest new value');
select is((select count(*)::int from public.character_log
  where character_id = '00000000-0000-0000-0000-00000000aaaa'),
  5, 'GM reads the full history (name, VIT, AGI, bio, identidade)');

select lives_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000bbbb', '[{"path":["gm"],"value":true}]')$$,
  'GM can patch any character');
select lives_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000bbbb',
    '[{"path":["ficha","identidade","nivel"],"value":4},{"path":["informacoes","progresso","exp"],"value":300},
      {"path":["informacoes","progresso","pr"],"value":12}]')$$,
  'the GM changes level, EXP and PR');

-- ----- Size caps -----
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000bbbb',
    jsonb_build_array(jsonb_build_object('path', '["bio"]'::jsonb, 'value', repeat('x', 70000))))$$,
  '22023', 'patch too large', 'a batch over 64 kB is refused');

-- ----- Live updates carry the batch, not the sheet -----
reset role;
select ok(
  exists (select 1 from realtime.messages
    where topic = 'character:00000000-0000-0000-0000-00000000bbbb'
      and payload -> 'patches' = '[{"path":["ficha","identidade","nivel"],"value":4},{"path":["informacoes","progresso","exp"],"value":300},{"path":["informacoes","progresso","pr"],"value":12}]'::jsonb),
  'a save broadcasts its batch on the sheet topic');
select is(
  (select max((payload ->> 'version')::int) from realtime.messages
    where topic = 'party' and payload ->> 'id' = '00000000-0000-0000-0000-00000000bbbb'),
  (select version from public.characters where id = '00000000-0000-0000-0000-00000000bbbb'),
  'with the new version, also on the GM''s party topic');
select ok(
  not exists (select 1 from realtime.messages where payload ? 'data'),
  'the sheet itself is never in a message');
update public.characters set name = 'Renomeada' where id = '00000000-0000-0000-0000-00000000bbbb';
select ok(
  exists (select 1 from realtime.messages
    where topic = 'character:00000000-0000-0000-0000-00000000bbbb'
      and payload -> 'reload' = 'true'::jsonb
      and (payload ->> 'version')::int = (select version from public.characters
        where id = '00000000-0000-0000-0000-00000000bbbb')),
  'any other update tells listeners to reload');
select ok(
  not exists (select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'characters'),
  'whole rows are no longer published');

-- Who may listen (the realtime server checks the topic with these policies).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select set_config('realtime.topic', 'character:00000000-0000-0000-0000-00000000bbbb', true);
select is((select count(*)::int from realtime.messages), 0,
  'a player cannot listen to another player''s sheet');
select set_config('realtime.topic', 'party', true);
select is((select count(*)::int from realtime.messages), 0, 'nor to the party topic');
select set_config('realtime.topic', 'character:00000000-0000-0000-0000-00000000aaaa', true);
select ok((select count(*)::int from realtime.messages) > 0, 'but she listens to her own sheet');
reset role;

select * from finish();
rollback;
