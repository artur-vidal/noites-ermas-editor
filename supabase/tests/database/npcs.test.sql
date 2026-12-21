-- NPC codex: hidden NPCs and secrets are the GM's; a revealed Confidant names its Arcana.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.npcs; -- leftovers from e2e runs
insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana');
delete from public.confidants;
insert into public.confidants (arcana, nome) values (6, ''), (7, 'Outro nome');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  insert into public.npcs (id, nome, arcana, confidente, oculto) values
    ('00000000-0000-0000-0000-00000000c001', 'Hana', 6, true, false),
    ('00000000-0000-0000-0000-00000000c002', 'Vilão Misterioso', null, false, true);
  insert into public.npc_secrets (npc_id, notas) values
    ('00000000-0000-0000-0000-00000000c001', 'É a irmã do vilão.');
$$, 'the GM adds a revealed Confidant and a hidden NPC');
select is((select nome from public.confidants where arcana = 6), 'Hana',
  'the Confidant names its Arcana''s confidant when empty');
select throws_ok($$insert into public.npcs (nome, arcana, confidente) values ('Outra', 6, true)$$,
  '23505', null, 'one Confidant per Arcana');
select throws_ok($$insert into public.npcs (nome, confidente) values ('Sem arcana', true)$$,
  '23514', null, 'a Confidant needs an Arcana');
select lives_ok($$insert into public.npcs (nome, arcana, confidente) values ('Colega', 6, false)$$,
  'an NPC can have an Arcana without being the Confidant');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.npcs where oculto), 0, 'the player sees no hidden NPC');
select ok(exists(select 1 from public.npcs where nome = 'Hana'), 'the player sees the revealed one');
select is((select count(*)::int from public.npc_secrets), 0, 'the player cannot read secrets');
select throws_ok($$insert into public.npcs (nome) values ('x')$$, '42501', null, 'the player cannot add NPCs');

select ok((select rev from public.codex_state) > 0, 'NPC changes bump the codex revision');

-- Groups: an NPC can be in several; the old single `grupo` follows the first one.
reset role;
insert into public.npcs (id, nome, grupos) values
  ('00000000-0000-0000-0000-00000000c003', 'Takeshi', '{Escola,"Clube de Kendo"}');
select is((select grupo from public.npcs where id = '00000000-0000-0000-0000-00000000c003'),
  'Escola', 'the old group field shows the first group');
select throws_ok(
  $$update public.npcs set grupos = array[repeat('x', 41)]
    where id = '00000000-0000-0000-0000-00000000c003'$$,
  '23514', null, 'a group name has at most 40 characters');
select throws_ok(
  $$update public.npcs set grupos = array_fill('g'::text, array[13])
    where id = '00000000-0000-0000-0000-00000000c003'$$,
  '23514', null, 'an NPC is in at most 12 groups');
update public.npcs set grupo = 'Família' where id = '00000000-0000-0000-0000-00000000c003';
select is((select grupos from public.npcs where id = '00000000-0000-0000-0000-00000000c003'),
  '{Família}'::text[], 'a group set from the old site becomes the list');
update public.npcs set grupo = '' where id = '00000000-0000-0000-0000-00000000c003';
select is((select grupos from public.npcs where id = '00000000-0000-0000-0000-00000000c003'),
  '{}'::text[], 'and clearing it empties the list');
insert into public.npcs (nome, grupo) values ('Velho', 'Escola');
select is((select grupos from public.npcs where nome = 'Velho'), '{Escola}'::text[],
  'an NPC created by the old site keeps its group');

select * from finish();
rollback;
