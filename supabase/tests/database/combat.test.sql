-- Combat tracker: GM-only details, public order for everyone, initiative from the dice roller.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';
insert into public.characters (id, owner_id, data) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1',
   '{"ficha":{"identidade":{"personagem":"Akira"}}}');

-- Start from an empty fight (the local database may have leftovers from e2e runs).
delete from public.combat_entries;
update public.combat_state set active = false, round = 0, turn = null;

set local role authenticated;

-- The GM starts a fight: Akira, a visible Sombra and a hidden one.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$
  insert into public.combat_entries (kind, character_id, name, agi) values
    ('pc', '00000000-0000-0000-0000-00000000aaaa', 'Akira', 2);
  insert into public.combat_entries (kind, name, init, agi, hp, hp_max) values
    ('npc', 'Pixie', 9, 1, 20, 20);
  insert into public.combat_entries (kind, name, init, agi, hp, hp_max, hidden) values
    ('npc', 'Emboscada', 12, 3, 40, 40, true);
  update public.combat_state set active = true, round = 1;
$$, 'the GM sets up a combat');

-- The player rolls initiative in the dice roller: it lands in the tracker.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
create temp table r as
  select * from public.roll_dice('00000000-0000-0000-0000-00000000aaaa', 'iniciativa', 'Iniciativa',
    '[{"n":1,"sides":12,"sign":1}]', 20);
select is((select jsonb_array_length(public_order) from public.combat_state), 2,
  'the player sees two entries (the hidden enemy is left out)');
select is((select public_order -> 0 ->> 'name' from public.combat_state), 'Akira',
  'initiative 21+ puts Akira first');
select is((select (public_order -> 0 ->> 'init')::int from public.combat_state), (select total from r),
  'the rolled initiative is in the order');
select ok((select not (public_order -> 1 ? 'hp') from public.combat_state), 'no enemy HP in the public order');
select is((select count(*)::int from public.combat_entries), 0, 'the player cannot read the GM''s entries');
select throws_ok($$insert into public.combat_entries (kind, name) values ('npc', 'x')$$,
  '42501', null, 'the player cannot add entries');
update public.combat_state set round = 99;
select is((select round from public.combat_state), 1, 'the player cannot change the round');

-- A second initiative roll doesn't overwrite the first.
select lives_ok($$select public.roll_dice('00000000-0000-0000-0000-00000000aaaa', 'iniciativa', '',
  '[{"n":1,"sides":12,"sign":1}]', -50)$$, 'rolling again works');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select init from public.combat_entries where kind = 'pc'), (select total from r),
  'the first roll is kept');

select * from finish();
rollback;
