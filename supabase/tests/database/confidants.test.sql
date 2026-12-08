-- Shared confidants: everyone reads, only the GM edits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

select is((select count(*)::int from public.confidants), 22, 'one row per Arcana (0–21)');

-- ----- Anonymous -----
set local role anon;
select throws_ok('select count(*) from public.confidants', '42501', null, 'anon cannot read confidants');

-- ----- Player -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select is((select count(*)::int from public.confidants), 22, 'players read all confidants');
update public.confidants set nome = 'Hackeado', rank = 10 where arcana = 0;
reset role;
select isnt((select nome from public.confidants where arcana = 0), 'Hackeado', 'players cannot edit confidants');

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

update public.confidants set nome = 'Igor', rank = 3 where arcana = 0;
select is((select nome || ':' || rank from public.confidants where arcana = 0), 'Igor:3', 'the GM edits confidants');
select is((select updated_by from public.confidants where arcana = 0),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'edits record who made them');
select throws_ok($$insert into public.confidants (arcana) values (5)$$, '42501', null,
  'rows are fixed: no inserts, even for the GM');

select * from finish();
rollback;
