-- NPC codex: hidden NPCs and secrets are the GM's; a revealed Confidant names its Arcana.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
delete from public.npcs; -- leftovers from e2e runs
insert into public.characters (id, owner_id, name) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1', 'Personagem da Ana');
insert into public.character_confidants (character_id, arcana, nome) values
  ('00000000-0000-0000-0000-00000000aaaa', 6, ''),
  ('00000000-0000-0000-0000-00000000aaaa', 7, 'Outro nome');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  insert into public.npcs (id, nome, arcana, confidente, oculto) values
    ('00000000-0000-0000-0000-00000000c001', 'Hana', 6, true, false),
    ('00000000-0000-0000-0000-00000000c002', 'Vilão Misterioso', null, false, true);
  insert into public.npc_secrets (npc_id, notas) values
    ('00000000-0000-0000-0000-00000000c001', 'É a irmã do vilão.');
$$, 'the GM adds a revealed Confidant and a hidden NPC');
select is((select nome from public.character_confidants where arcana = 6
  and character_id = '00000000-0000-0000-0000-00000000aaaa'), 'Hana',
  'the Confidant names the empty rows of its Arcana');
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

select * from finish();
rollback;
