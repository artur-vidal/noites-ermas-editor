-- Confidants per character: the owner (and the GM) reads them; only the GM changes them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bruno@noites-ermas.local',  '{"username":"bruno"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.character_confidants; -- leftovers from e2e runs

insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana'),
  ('00000000-0000-0000-0000-00000000bbbb', '00000000-0000-0000-0000-0000000000c1', 'Personagem do Bruno');
insert into public.character_confidants (character_id, arcana, nome, rank) values
  ('00000000-0000-0000-0000-00000000aaaa', 0, 'Igor', 3),
  ('00000000-0000-0000-0000-00000000bbbb', 0, 'Igor', 40);

-- ----- Anonymous -----
set local role anon;
select throws_ok('select count(*) from public.character_confidants', '42501', null,
  'anon cannot read confidants');

-- ----- Player Ana -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select results_eq(
  $$select character_id::text, rank from public.character_confidants$$,
  $$values ('00000000-0000-0000-0000-00000000aaaa'::text, 3::smallint)$$,
  'a player reads only her own character''s confidants');
update public.character_confidants set rank = 99;
select throws_ok(
  $$insert into public.character_confidants (character_id, arcana) values ('00000000-0000-0000-0000-00000000aaaa', 5)$$,
  '42501', null, 'players cannot add confidants');
delete from public.character_confidants;
reset role;
select is((select rank from public.character_confidants
  where character_id = '00000000-0000-0000-0000-00000000aaaa'), 3::smallint,
  'players cannot change or remove confidants');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from public.character_confidants), 2, 'the GM reads every character''s');
select lives_ok(
  $$insert into public.character_confidants (character_id, arcana, nome) values ('00000000-0000-0000-0000-00000000aaaa', 6, 'Hana')$$,
  'the GM adds a confidant');
select throws_ok(
  $$insert into public.character_confidants (character_id, arcana) values ('00000000-0000-0000-0000-00000000aaaa', 6)$$,
  '23505', null, 'one confidant per Arcana for each character');
select throws_ok(
  $$update public.character_confidants set rank = 101 where arcana = 6$$,
  '23514', null, 'rank goes from 0 to 100');
update public.character_confidants set rank = 12 where arcana = 0
  and character_id = '00000000-0000-0000-0000-00000000aaaa';
select results_eq(
  $$select rank from public.character_confidants where arcana = 0 order by rank$$,
  $$values (12::smallint), (40::smallint)$$,
  'the GM changes one character''s bond without touching the others');
select is((select updated_by from public.character_confidants where arcana = 0 and rank = 12),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'edits record who made them');
delete from public.character_confidants where arcana = 6;
select is((select count(*)::int from public.character_confidants where arcana = 6), 0,
  'the GM removes a confidant');

select * from finish();
rollback;
