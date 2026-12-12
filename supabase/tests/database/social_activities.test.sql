-- Social activities log: the GM's only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$insert into public.social_activities (character_id, atividade, habilidade, pontos)
  values ('00000000-0000-0000-0000-00000000aaaa', 'Estudou na biblioteca', 'conhecimento', 2)$$,
  'the GM logs an activity');
select throws_ok($$insert into public.social_activities (character_id, atividade, habilidade, pontos)
  values ('00000000-0000-0000-0000-00000000aaaa', 'x', 'magia', 2)$$,
  '23514', null, 'only the six social skills');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.social_activities), 0, 'the owner cannot read the log');
select throws_ok($$insert into public.social_activities (character_id, atividade, habilidade, pontos)
  values ('00000000-0000-0000-0000-00000000aaaa', 'x', 'charme', 5)$$,
  '42501', null, 'players cannot log activities');

select * from finish();
rollback;
