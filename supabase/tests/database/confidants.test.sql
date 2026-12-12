-- Confidants: one shared list everyone reads; bonds per character, read by the owner (and the
-- GM). Only the GM changes either.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bruno@noites-ermas.local',  '{"username":"bruno"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.confidants; -- leftovers from e2e runs (bonds go with them)

insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana'),
  ('00000000-0000-0000-0000-00000000bbbb', '00000000-0000-0000-0000-0000000000c1', 'Personagem do Bruno');
insert into public.confidants (arcana, nome) values (0, 'Igor');
insert into public.character_confidants (character_id, arcana, rank) values
  ('00000000-0000-0000-0000-00000000aaaa', 0, 3),
  ('00000000-0000-0000-0000-00000000bbbb', 0, 40);

-- ----- Anonymous -----
set local role anon;
select throws_ok('select count(*) from public.confidants', '42501', null,
  'anon cannot read the confidants');
select throws_ok('select count(*) from public.character_confidants', '42501', null,
  'anon cannot read bonds');

-- ----- Player Ana -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select is((select nome from public.confidants where arcana = 0), 'Igor',
  'players read the shared list');
select results_eq(
  $$select character_id::text, rank from public.character_confidants$$,
  $$values ('00000000-0000-0000-0000-00000000aaaa'::text, 3::smallint)$$,
  'a player reads only her own character''s bonds');
update public.character_confidants set rank = 99;
update public.confidants set nome = 'Outro';
select throws_ok($$insert into public.confidants (arcana) values (5)$$,
  '42501', null, 'players cannot add confidants');
select throws_ok(
  $$insert into public.character_confidants (character_id, arcana) values ('00000000-0000-0000-0000-00000000aaaa', 0)$$,
  '42501', null, 'players cannot add bonds');
delete from public.character_confidants;
delete from public.confidants;
reset role;
select is((select rank from public.character_confidants
  where character_id = '00000000-0000-0000-0000-00000000aaaa'), 3::smallint,
  'players cannot change or remove bonds');
select is((select nome from public.confidants where arcana = 0), 'Igor',
  'players cannot change or remove confidants');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok($$insert into public.confidants (arcana, nome) values (6, 'Hana')$$,
  'the GM adds a confidant');
select throws_ok($$insert into public.confidants (arcana) values (6)$$,
  '23505', null, 'one confidant per Arcana');
select throws_ok(
  $$insert into public.character_confidants (character_id, arcana) values ('00000000-0000-0000-0000-00000000aaaa', 9)$$,
  '23503', null, 'a bond needs a confidant on that Arcana');
select throws_ok(
  $$update public.character_confidants set rank = 101 where arcana = 0$$,
  '23514', null, 'rank goes from 0 to 100');
insert into public.character_confidants (character_id, arcana, rank)
values ('00000000-0000-0000-0000-00000000aaaa', 0, 12)
on conflict (character_id, arcana) do update set rank = excluded.rank;
select results_eq(
  $$select rank from public.character_confidants where arcana = 0 order by rank$$,
  $$values (12::smallint), (40::smallint)$$,
  'the GM changes one character''s bond without touching the others');
update public.confidants set arcana = 1 where arcana = 0;
select is((select count(*)::int from public.character_confidants where arcana = 1), 2,
  'moving a confidant to another Arcana moves the bonds');
delete from public.confidants where arcana = 1;
select is((select count(*)::int from public.character_confidants), 0,
  'removing a confidant removes the bonds');

select * from finish();
rollback;
