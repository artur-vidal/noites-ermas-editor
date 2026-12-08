-- Row Level Security tests. Run with: npm run db:test  (needs Docker; uses the local stack)
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Fixtures: one GM and two players (profiles are created by the auth trigger).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bruno@noites-ermas.local',  '{}');
update public.profiles set role = 'gm' where username = 'mestre';

insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana'),
  ('00000000-0000-0000-0000-00000000bbbb', '00000000-0000-0000-0000-0000000000c1', 'Personagem do Bruno');

select is((select username from public.profiles where id = '00000000-0000-0000-0000-0000000000c1'),
  'bruno', 'username falls back to the e-mail local part');

-- ----- Anonymous -----
set local role anon;
select throws_ok('select count(*) from public.characters', '42501', null,
  'anon cannot read characters');
select is((select public.ping()), 1, 'anon can call ping() for keep-alive');

-- ----- Player Ana -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select is((select count(*)::int from public.characters), 1, 'player sees only one character');
select is((select name from public.characters), 'Personagem da Ana', 'and it is her own');
select is((select count(*)::int from public.profiles), 1, 'player sees only her own profile');

select throws_ok(
  $$select public.patch_character('00000000-0000-0000-0000-00000000bbbb', '[{"path":["x"],"value":1}]')$$,
  '42501', null, 'player cannot modify another player''s character');

select is(public.patch_character('00000000-0000-0000-0000-00000000aaaa', '[{"path":["x"],"value":1}]'),
  2, 'player can edit her own character (version bumps to 2)');
select is((select data from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  '{"x":1}'::jsonb, 'and the change is stored');

update public.characters set owner_id = '00000000-0000-0000-0000-0000000000c1'
  where id = '00000000-0000-0000-0000-00000000aaaa';
select is((select owner_id from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  '00000000-0000-0000-0000-0000000000b1'::uuid, 'player cannot give her character to someone else');

update public.profiles set role = 'gm' where id = '00000000-0000-0000-0000-0000000000b1';
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'player', 'player cannot promote herself to GM');

select throws_ok(
  $$insert into public.characters (owner_id) values ('00000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'player cannot create characters');

delete from public.characters where id = '00000000-0000-0000-0000-00000000aaaa';
reset role;
select is((select count(*)::int from public.characters where id = '00000000-0000-0000-0000-00000000aaaa'),
  1, 'player cannot delete her character');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from public.characters
  where id in ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-00000000bbbb')),
  2, 'GM sees every character');
update public.characters set data = '{"gm":true}' where id = '00000000-0000-0000-0000-00000000bbbb';
select is((select data from public.characters where id = '00000000-0000-0000-0000-00000000bbbb'),
  '{"gm":true}'::jsonb, 'GM can edit any character');
select lives_ok(
  $$insert into public.characters (owner_id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Extra')$$,
  'GM can create characters');

select * from finish();
rollback;
