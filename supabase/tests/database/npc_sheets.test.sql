-- NPC sheets: the GM's own sheets, never visible to players.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

insert into public.npcs (id, nome) values
  ('00000000-0000-0000-0000-00000000c0de', 'Aurélio Vargas'),
  ('00000000-0000-0000-0000-00000000c0df', 'Outro NPC'),
  ('00000000-0000-0000-0000-00000000c0e0', 'Capanga');

insert into public.characters (id, owner_id) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1');

-- ----- The GM creates an NPC sheet linked to the codex -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.characters (id, owner_id, kind, name) values
    ('00000000-0000-0000-0000-00000000dddd', '00000000-0000-0000-0000-0000000000a1', 'npc',
     'Aurélio Vargas'),
    ('00000000-0000-0000-0000-00000000eeee', '00000000-0000-0000-0000-0000000000a1', 'npc',
     'Capangas')$$,
  'the GM creates NPC sheets');
select lives_ok(
  $$insert into public.npc_sheet_links (npc_id, character_id) values
    ('00000000-0000-0000-0000-00000000c0de', '00000000-0000-0000-0000-00000000dddd'),
    ('00000000-0000-0000-0000-00000000c0df', '00000000-0000-0000-0000-00000000dddd'),
    ('00000000-0000-0000-0000-00000000c0e0', '00000000-0000-0000-0000-00000000eeee')$$,
  'one sheet serves several NPCs');
select throws_ok(
  $$insert into public.npc_sheet_links (npc_id, character_id) values
    ('00000000-0000-0000-0000-00000000c0de', '00000000-0000-0000-0000-00000000eeee')$$,
  '23505', null, 'an NPC uses one sheet at a time');
select lives_ok(
  $$update public.npc_sheet_links set character_id = '00000000-0000-0000-0000-00000000eeee'
    where npc_id = '00000000-0000-0000-0000-00000000c0df'$$,
  'an NPC moves to another sheet');
select throws_ok(
  $$insert into public.npc_sheet_links (npc_id, character_id) values
    ('00000000-0000-0000-0000-00000000c0e0', '00000000-0000-0000-0000-00000000aaaa')$$,
  '23514', 'Só fichas de NPC se ligam a NPCs.', 'a player sheet is never linked to an NPC');
select throws_ok(
  $$insert into public.characters (owner_id, kind) values
    ('00000000-0000-0000-0000-0000000000b1', 'npc')$$,
  '42501', 'Fichas de NPC pertencem ao mestre.', 'an NPC sheet cannot belong to a player');
select throws_ok(
  $$update public.characters set owner_id = '00000000-0000-0000-0000-0000000000b1'
    where id = '00000000-0000-0000-0000-00000000dddd'$$,
  '42501', 'Fichas de NPC pertencem ao mestre.', 'nor be handed to a player later');
select lives_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000dddd',
    '[{"path":["ficha","social","charme","grau"],"value":3}]')$$,
  'the GM edits the NPC sheet');
select ok(public.can_access_character('00000000-0000-0000-0000-00000000dddd'),
  'the GM reaches its images and live topic');

-- ----- A player never sees it -----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.characters where kind = 'npc'), 0,
  'players do not see NPC sheets');
select is((select count(*)::int from public.characters), 1, 'only their own sheet');
select is((select count(*)::int from public.npc_sheet_links), 0,
  'nor which NPCs have a sheet');
select throws_ok(
  $$insert into public.npc_sheet_links (npc_id, character_id) values
    ('00000000-0000-0000-0000-00000000c0e0', '00000000-0000-0000-0000-00000000dddd')$$,
  '42501', null, 'nor link one');
select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000dddd',
    '[{"path":["ficha","identidade","personagem"],"value":"x"}]')$$,
  '42501', null, 'players cannot edit an NPC sheet');
select ok(not public.can_access_character('00000000-0000-0000-0000-00000000dddd'),
  'nor reach its images');
select throws_ok(
  $$select public.roll_dice('00000000-0000-0000-0000-00000000dddd', 'livre', '', '[{"n":1,"sides":6}]')$$,
  '42501', null, 'nor roll with it');
select set_config('realtime.topic', 'character:00000000-0000-0000-0000-00000000dddd', true);
select is((select count(*)::int from realtime.messages), 0, 'nor listen to its changes');

-- A GM demoted to player keeps no access to the NPC sheets they owned.
reset role;
update public.profiles set role = 'player' where username = 'mestre';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.characters where kind = 'npc'), 0,
  'a demoted GM no longer sees the NPC sheets');
reset role;
update public.profiles set role = 'gm' where username = 'mestre';

-- ----- Live updates stay off the party topic -----
select ok(
  exists (select 1 from realtime.messages
    where topic = 'character:00000000-0000-0000-0000-00000000dddd' and payload ? 'patches'),
  'an NPC sheet save goes to its own topic');
select ok(
  not exists (select 1 from realtime.messages
    where topic = 'party' and payload ->> 'id' = '00000000-0000-0000-0000-00000000dddd'),
  'but not to the party topic');

-- Turning a player sheet into an NPC sheet (e.g. moving an NPC off a player account).
update public.characters
  set kind = 'npc', owner_id = '00000000-0000-0000-0000-0000000000a1'
  where id = '00000000-0000-0000-0000-00000000aaaa';
select ok(
  exists (select 1 from realtime.messages
    where topic = 'party' and payload ->> 'id' = '00000000-0000-0000-0000-00000000aaaa'
      and payload ->> 'op' = 'kind'),
  'the party hears that a sheet became an NPC sheet');

-- Deleting an NPC keeps its sheet.
delete from public.npcs where id = '00000000-0000-0000-0000-00000000c0de';
select is((select count(*)::int from public.npc_sheet_links
    where character_id = '00000000-0000-0000-0000-00000000dddd'),
  0, 'deleting the NPC unlinks it');
select is((select kind from public.characters where id = '00000000-0000-0000-0000-00000000dddd'),
  'npc', 'and the sheet stays an NPC sheet');

-- A sheet that stops being an NPC sheet loses its NPCs; a deleted sheet too.
update public.characters set kind = 'pc' where id = '00000000-0000-0000-0000-00000000eeee';
select is((select count(*)::int from public.npc_sheet_links
    where character_id = '00000000-0000-0000-0000-00000000eeee'),
  0, 'a sheet that is no longer an NPC sheet loses its NPCs');
insert into public.npc_sheet_links (npc_id, character_id) values
  ('00000000-0000-0000-0000-00000000c0e0', '00000000-0000-0000-0000-00000000dddd');
delete from public.characters where id = '00000000-0000-0000-0000-00000000dddd';
select is((select count(*)::int from public.npc_sheet_links), 0,
  'deleting the sheet frees its NPCs');
select is((select count(*)::int from public.npcs), 2, 'who stay in the codex');

select * from finish();
rollback;
