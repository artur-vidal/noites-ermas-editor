-- Compendium: everyone reads, only the GM writes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$insert into public.compendium (id, kind, nome, dados) values
  ('magia:teste:x', 'magia', 'Magia Teste', '{"tier":"I"}')$$, 'the GM adds an entry');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select nome from public.compendium where id = 'magia:teste:x'), 'Magia Teste', 'a player reads it');
select throws_ok($$insert into public.compendium (id, kind, nome) values ('arma:teste:y', 'arma', 'Y')$$,
  '42501', null, 'a player cannot add entries');
update public.compendium set nome = 'Hack' where id = 'magia:teste:x';
select is((select nome from public.compendium where id = 'magia:teste:x'), 'Magia Teste', 'nor change them');

select * from finish();
rollback;
