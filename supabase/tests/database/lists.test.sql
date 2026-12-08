-- Editable lists: everyone reads, only the GM writes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

-- ----- GM -----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select lives_ok(
  $$insert into public.list_items (kind, key, data) values ('status', 'test-sangrando', '{"nome":"Sangrando"}')$$,
  'the GM adds a custom status');
select lives_ok(
  $$insert into public.list_items (kind, key, custom, hidden) values ('classe', 'test-Tocha', false, true)$$,
  'the GM hides a book class');
select throws_ok(
  $$insert into public.list_items (kind, key) values ('arma', 'x')$$,
  '23514', null, 'only known kinds are accepted');

-- ----- Player -----
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select is((select count(*)::int from public.list_items where key like 'test-%'), 2, 'players read the lists');
select throws_ok(
  $$insert into public.list_items (kind, key) values ('tipo', 'test-hack')$$,
  '42501', null, 'players cannot add items');
delete from public.list_items where key = 'test-sangrando';
reset role;
select is((select count(*)::int from public.list_items where key = 'test-sangrando'), 1,
  'players cannot delete items');

select * from finish();
rollback;
