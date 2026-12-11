-- Per-account preferences (theme, collapsed sidebar). Run with: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bruno@noites-ermas.local',  '{"username":"bruno"}');
update public.profiles set role = 'gm' where username = 'mestre';

select is((select theme from public.profiles where username = 'ana'), null,
  'theme starts unset');
select is((select sidebar_collapsed from public.profiles where username = 'ana'), false,
  'sidebar starts open');

-- ----- Anonymous -----
set local role anon;
select throws_ok($$select public.set_my_preferences('light', true)$$, '42501', null,
  'anon cannot save preferences');

-- ----- Player Ana -----
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select lives_ok($$select public.set_my_preferences('light', null)$$, 'a player saves her theme');
select lives_ok($$select public.set_my_preferences(null, true)$$,
  'and later only the sidebar (theme kept)');
select throws_ok($$select public.set_my_preferences('sepia', null)$$, '22023', null,
  'an unknown theme is refused');
update public.profiles set role = 'gm' where username = 'ana'; -- RLS: no rows change
select is((select role from public.profiles where username = 'ana'), 'player',
  'players still cannot update their profile directly');

reset role;
select results_eq(
  $$select theme, sidebar_collapsed from public.profiles where username = 'ana'$$,
  $$values ('light'::text, true)$$,
  'Ana''s preferences are stored');
select results_eq(
  $$select theme, sidebar_collapsed from public.profiles where username = 'bruno'$$,
  $$values (null::text, false)$$,
  'and nobody else''s changed');

select * from finish();
rollback;
