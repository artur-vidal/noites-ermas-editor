-- Calendar: everyone sees today and visible marks; notes and hidden marks are the GM's.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
-- the local database may have marks from e2e runs
delete from public.calendar_marks;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  update public.calendar_state set hoje = '2026-04-10', periodo = 'tarde';
  insert into public.calendar_marks (dia, titulo) values ('2026-04-15', 'Prova');
  insert into public.calendar_marks (dia, titulo, oculta) values ('2026-04-20', 'Emboscada', true);
  insert into public.calendar_notes (dia, periodo, texto) values ('2026-04-10', 'tarde', 'Encontraram a carta.');
$$, 'the GM sets today, marks days and writes a note');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select hoje from public.calendar_state), '2026-04-10'::date, 'the player sees today');
select is((select count(*)::int from public.calendar_marks), 1, 'the player sees only the visible mark');
select is((select count(*)::int from public.calendar_notes), 0, 'the player cannot read the notes');
select throws_ok($$insert into public.calendar_marks (dia, titulo) values ('2026-04-16', 'x')$$,
  '42501', null, 'the player cannot mark days');
select throws_ok($$insert into public.calendar_notes (dia, periodo, texto) values ('2026-04-10', 'dia', 'x')$$,
  '42501', null, 'the player cannot write notes');
update public.calendar_state set periodo = 'noite';
select is((select periodo from public.calendar_state), 'tarde', 'the player cannot change the period');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.calendar_marks), 2, 'the GM sees the hidden mark too');

select * from finish();
rollback;
