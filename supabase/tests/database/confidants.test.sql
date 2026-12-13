-- Confidants: one shared list with one bond rank each. Everyone reads it; only the GM changes it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.confidants; -- leftovers from e2e runs
insert into public.confidants (arcana, nome, rank) values (0, 'Igor', 3);

-- ----- Anonymous -----
set local role anon;
select throws_ok('select count(*) from public.confidants', '42501', null,
  'anon cannot read the confidants');

-- ----- Player -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select results_eq($$select nome, rank from public.confidants$$,
  $$values ('Igor'::text, 3::smallint)$$, 'players read the list and the bond');
update public.confidants set rank = 99, nome = 'Outro';
select throws_ok($$insert into public.confidants (arcana) values (5)$$,
  '42501', null, 'players cannot add confidants');
delete from public.confidants;
reset role;
select results_eq($$select nome, rank from public.confidants$$,
  $$values ('Igor'::text, 3::smallint)$$, 'players cannot change or remove confidants');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok($$insert into public.confidants (arcana, nome) values (6, 'Hana')$$,
  'the GM adds a confidant');
select throws_ok($$insert into public.confidants (arcana) values (6)$$,
  '23505', null, 'one confidant per Arcana');
select throws_ok($$update public.confidants set rank = 101 where arcana = 6$$,
  '23514', null, 'rank goes from 0 to 100');
update public.confidants set rank = 12 where arcana = 0;
select is((select updated_by from public.confidants where arcana = 0),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'edits record who made them');
delete from public.confidants where arcana = 6;
select is((select count(*)::int from public.confidants where arcana = 6), 0,
  'the GM removes a confidant');

select * from finish();
rollback;
