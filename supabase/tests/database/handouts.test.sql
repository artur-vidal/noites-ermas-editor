-- Handouts: drafts are the GM's; players read sent ones only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.handouts; -- leftovers from e2e runs

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  insert into public.handouts (titulo, sent_at) values ('Carta anônima', now());
  insert into public.handouts (titulo) values ('Rascunho secreto');
$$, 'the GM sends one and keeps a draft');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.handouts), 1, 'the player sees only the sent one');
select is((select titulo from public.handouts), 'Carta anônima', 'which is the sent one');
select throws_ok($$insert into public.handouts (titulo) values ('x')$$, '42501', null, 'the player cannot send');
update public.handouts set titulo = 'hack';
select is((select titulo from public.handouts), 'Carta anônima', 'nor change it');

select * from finish();
rollback;
