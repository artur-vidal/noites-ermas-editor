-- Handouts: drafts are the GM's; players read sent ones only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bia@noites-ermas.local',    '{"username":"bia"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.handouts; -- leftovers from e2e runs

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  insert into public.handouts (titulo, sent_at) values ('Carta anônima', now());
  insert into public.handouts (titulo) values ('Rascunho secreto');
  insert into public.handouts (titulo, sent_at, destinatarios)
    values ('Só para a Bia', now(), array['00000000-0000-0000-0000-0000000000c1'::uuid]);
$$, 'the GM sends one to all, one to Bia only, and keeps a draft');

select is((select modo from public.handouts where titulo = 'Carta anônima'), 'item', 'handouts are items by default');
select throws_ok($$insert into public.handouts (titulo, modo) values ('x', 'coisa')$$, '23514', null, 'the mode is item, ser or estatico');
select lives_ok($$insert into public.handouts (titulo, modo) values ('Mapa', 'estatico')$$, 'a static handout (image only)');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.handouts), 1, 'the player sees only the sent one');
select is((select titulo from public.handouts), 'Carta anônima', 'which is the sent one');
select throws_ok($$insert into public.handouts (titulo) values ('x')$$, '42501', null, 'the player cannot send');
update public.handouts set titulo = 'hack';
select is((select titulo from public.handouts), 'Carta anônima', 'nor change it');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is((select count(*)::int from public.handouts), 2, 'Bia sees the one for everyone and hers');
select ok(exists(select 1 from public.handouts where titulo = 'Só para a Bia'), 'including hers');

select * from finish();
rollback;
