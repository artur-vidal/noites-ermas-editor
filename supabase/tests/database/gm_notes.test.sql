-- GM notes are invisible to players.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
insert into public.characters (id, owner_id) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.gm_notes (character_id, body) values ('00000000-0000-0000-0000-00000000aaaa', 'Segredo: é a irmã do vilão')$$,
  'the GM writes a note');
select is((select count(*)::int from public.gm_notes where character_id = '00000000-0000-0000-0000-00000000aaaa'),
  1, 'the GM reads it');

-- Even the character's owner can't see it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.gm_notes), 0, 'the player cannot read GM notes');
select throws_ok(
  $$insert into public.gm_notes (character_id, body) values ('00000000-0000-0000-0000-00000000aaaa', 'x')$$,
  '42501', null, 'the player cannot write GM notes');

select * from finish();
rollback;
