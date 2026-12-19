-- Dice are rolled by the database; Luck Charges are spent atomically; secret rolls stay hidden.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'bia@noites-ermas.local',    '{"username":"bia"}');
update public.profiles set role = 'gm' where username = 'mestre';
insert into public.characters (id, owner_id, data) values
  ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000b1',
   '{"ficha":{"identidade":{"personagem":"Akira"},"vitais":{"cargasSorte":3}}}');

set local role authenticated;

-- Ana rolls her hit dice: 4d6, all between 1 and 6.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
create temp table r as
  select * from public.roll_dice('00000000-0000-0000-0000-00000000aaaa', 'acerto', 'Acerto',
    '[{"n":4,"sides":6,"sign":1}]', 0, 1);
select is((select jsonb_array_length(dice -> 0 -> 'values') from r), 4, '4 dice rolled');
select ok((select bool_and(v::int between 1 and 6) from r, jsonb_array_elements_text(dice -> 0 -> 'values') v),
  'every die is between 1 and 6');
select is((select jsonb_array_length(dice -> 1 -> 'values') from r), 1, 'a Luck Charge adds 1d6 to a hit roll');
select is((select total from r), (select public.dice_sum(dice) from r), 'total is the sum of the dice');
select is((select character_name from r), 'Akira', 'the character name is recorded');
reset role;
select is((select (data #>> '{ficha,vitais,cargasSorte}')::int from public.characters
           where id = '00000000-0000-0000-0000-00000000aaaa'), 2, 'the charge was spent');
set local role authenticated;

-- A test spends charges as +1 each, after rolling too.
create temp table t as
  select * from public.roll_dice('00000000-0000-0000-0000-00000000aaaa', 'teste', 'Charme',
    '[{"n":1,"sides":4,"sign":1,"tag":"risco"},{"n":1,"sides":4,"sign":-1,"tag":"risco"}]', 3, 0);
select is((select total from t), (select public.dice_sum(dice) + 3 from t), 'risk dice: tier + d4 − d4');
select is((select total from public.add_luck_to_roll((select id from t), 2)),
  (select total + 2 from t), 'spending 2 charges after rolling adds +2');
select throws_ok(
  $$select public.add_luck_to_roll((select id from t), 1)$$,
  'P0001', null, 'cannot spend charges she does not have');

-- Someone else's character, bad dice.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select throws_ok(
  $$select public.roll_dice('00000000-0000-0000-0000-00000000aaaa', 'livre', '', '[{"n":1,"sides":6}]')$$,
  '42501', null, 'Bia cannot roll for Ana''s character');
select throws_ok(
  $$select public.roll_dice(null, 'livre', '', '[{"n":1,"sides":7}]')$$,
  '22023', null, 'a d7 is refused');
select throws_ok(
  $$insert into public.dice_rolls (kind, dice, total) values ('livre', '[]', 20)$$,
  '42501', null, 'nobody inserts a result by hand');

-- Bia sees Ana's public rolls; a secret GM roll stays hidden from her.
select is((select count(*)::int from public.dice_rolls where user_id::text like '00000000-0000-0000-0000-0000000000%'), 2, 'Bia sees the public rolls');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$select public.roll_dice(null, 'livre', 'Emboscada', '[{"n":1,"sides":20}]', 0, 0, '{}', true)$$,
  'the GM rolls in secret');
select is((select count(*)::int from public.dice_rolls where user_id::text like '00000000-0000-0000-0000-0000000000%'), 3, 'the GM sees everything');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is((select count(*)::int from public.dice_rolls where user_id::text like '00000000-0000-0000-0000-0000000000%'), 2, 'Bia does not see the secret roll');

-- Size cap: what a roll carries along (meta) stays small.
select throws_ok(
  $$select public.roll_dice(null, 'livre', '', '[{"n":1,"sides":6}]', 0, 0,
    jsonb_build_object('expr', repeat('x', 3000)))$$,
  '22023', 'meta too large', 'a roll with over 2 kB of meta is refused');
select lives_ok(
  $$select public.roll_dice(null, 'livre', '', '[{"n":1,"sides":6}]', 0, 0, '{"expr":"1d6+2"}')$$,
  'a normal meta is fine');

select * from finish();
rollback;
