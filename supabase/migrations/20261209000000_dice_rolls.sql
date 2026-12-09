-- Phase 6: dice roller with a shared log.
--
-- Dice are rolled HERE, never in the browser, so nobody can fake a result. Spending Luck
-- Charges (Cargas de Sorte) happens in the same transaction as the roll that uses them.

create table public.dice_rolls (
  id             bigint generated always as identity primary key,
  user_id        uuid references public.profiles (id) on delete set null,
  character_id   uuid references public.characters (id) on delete set null,
  -- Snapshots: players can't read other people's sheets or profiles, but they see their rolls.
  who            text not null default '',
  character_name text not null default '',
  kind           text not null check (kind in ('livre', 'acerto', 'esquiva', 'teste', 'critico', 'iniciativa', 'dano')),
  label          text not null default '' check (char_length(label) <= 120),
  -- [{ "sides": 6, "sign": 1, "tag": "sorte", "values": [3, 5] }, ...]
  dice           jsonb not null,
  modifier       integer not null default 0,
  -- Luck Charges spent on this roll (before or after rolling).
  luck           integer not null default 0,
  total          integer not null,
  -- Display-only extras chosen by the roller: difficulty, critical threshold, skill name...
  meta           jsonb not null default '{}'::jsonb,
  -- Only the roller and the GM see it.
  secret         boolean not null default false,
  at             timestamptz not null default now()
);

create index dice_rolls_at_idx on public.dice_rolls (id desc);

alter table public.dice_rolls enable row level security;

create policy "dice_rolls: read public, own, or gm"
  on public.dice_rolls for select
  to authenticated
  using (not secret or user_id = (select auth.uid()) or (select public.is_gm()));

-- The GM may clear the log; everything else goes through the functions below.
create policy "dice_rolls: gm deletes"
  on public.dice_rolls for delete
  to authenticated
  using ((select public.is_gm()));

revoke all on public.dice_rolls from anon;
revoke insert, update on public.dice_rolls from authenticated;

alter publication supabase_realtime add table public.dice_rolls;

-- ---------------------------------------------------------------------------
-- Roll n dice with `sides` faces. d1 is the book's "use the base value": always 1.
-- ---------------------------------------------------------------------------
create function public.roll_die_values(n integer, sides integer)
returns jsonb
language sql
volatile
set search_path = ''
as $$
  select coalesce(jsonb_agg(floor(random() * sides)::int + 1), '[]'::jsonb)
  from generate_series(1, n);
$$;

revoke all on function public.roll_die_values(integer, integer) from public, anon, authenticated;

-- Sum of a dice array: Σ sign × values.
create function public.dice_sum(p_dice jsonb)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum((t ->> 'sign')::int * v::int), 0)::int
  from jsonb_array_elements(p_dice) as t,
       jsonb_array_elements_text(t -> 'values') as v;
$$;

-- ---------------------------------------------------------------------------
-- Take `n` Luck Charges from a character (locks the row; refuses if there aren't enough).
-- Logged in the sheet history like any other edit.
-- ---------------------------------------------------------------------------
create function public.take_luck(p_character uuid, p_uid uuid, n integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb;
  v_have integer;
begin
  if n <= 0 then
    return;
  end if;
  select data into v_data from public.characters where id = p_character for update;
  v_have := coalesce((v_data #>> '{ficha,vitais,cargasSorte}')::numeric::int, 0);
  if v_have < n then
    raise exception 'Cargas de Sorte insuficientes (tem %, precisa de %)', v_have, n
      using errcode = 'P0001';
  end if;
  update public.characters
  set data = public.jsonb_set_deep(data, '{ficha,vitais,cargasSorte}', to_jsonb(v_have - n))
  where id = p_character;
  insert into public.character_log (character_id, user_id, path, old_value, new_value)
  values (p_character, p_uid, '{ficha,vitais,cargasSorte}', to_jsonb(v_have), to_jsonb(v_have - n));
end;
$$;

revoke all on function public.take_luck(uuid, uuid, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- roll_dice: roll, spend Luck Charges, and record the result for everyone.
--   p_terms = [{ "n": 3, "sides": 6, "sign": 1, "tag": "acerto" }, ...]   (sign 1 or -1)
--   p_luck  = charges spent now. Hit/dodge: +1d6 each. Tests and free rolls: +1 each.
--             Critical: the charge is the cost of the roll (no bonus).
-- ---------------------------------------------------------------------------
create function public.roll_dice(
  p_character uuid,
  p_kind      text,
  p_label     text,
  p_terms     jsonb,
  p_modifier  integer default 0,
  p_luck      integer default 0,
  p_meta      jsonb default '{}'::jsonb,
  p_secret    boolean default false
)
returns public.dice_rolls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_owner  uuid;
  v_char   text := '';
  v_who    text;
  v_term   jsonb;
  v_n      integer;
  v_sides  integer;
  v_sign   integer;
  v_count  integer := 0;
  v_dice   jsonb := '[]'::jsonb;
  v_flat   integer := 0;
  v_row    public.dice_rolls;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_terms) <> 'array' then
    raise exception 'p_terms must be an array' using errcode = '22023';
  end if;
  if p_luck < 0 or p_luck > 30 or abs(p_modifier) > 1000 then
    raise exception 'invalid luck or modifier' using errcode = '22023';
  end if;

  if p_character is not null then
    select owner_id, coalesce(nullif(btrim(data #>> '{ficha,identidade,personagem}'), ''), name)
      into v_owner, v_char
    from public.characters where id = p_character;
    if not found or (v_owner is distinct from v_uid and not public.is_gm()) then
      raise exception 'character not found or not allowed' using errcode = '42501';
    end if;
  elsif p_luck > 0 then
    raise exception 'Cargas de Sorte precisam de uma ficha' using errcode = '22023';
  end if;

  for v_term in select * from jsonb_array_elements(p_terms) loop
    v_n := (v_term ->> 'n')::int;
    v_sides := (v_term ->> 'sides')::int;
    v_sign := coalesce((v_term ->> 'sign')::int, 1);
    if v_n is null or v_n < 0 or v_sides not in (1, 2, 4, 6, 8, 10, 12, 20, 100) or v_sign not in (1, -1) then
      raise exception 'invalid dice term %', v_term using errcode = '22023';
    end if;
    v_count := v_count + v_n;
    v_dice := v_dice || jsonb_build_array(jsonb_build_object(
      'sides', v_sides, 'sign', v_sign, 'tag', coalesce(v_term ->> 'tag', ''),
      'values', public.roll_die_values(v_n, v_sides)));
  end loop;

  if p_luck > 0 then
    perform public.take_luck(p_character, v_uid, p_luck);
    if p_kind in ('acerto', 'esquiva') then
      v_count := v_count + p_luck;
      v_dice := v_dice || jsonb_build_array(jsonb_build_object(
        'sides', 6, 'sign', 1, 'tag', 'sorte', 'values', public.roll_die_values(p_luck, 6)));
    elsif p_kind <> 'critico' then
      v_flat := p_luck;
    end if;
  end if;

  if v_count > 200 then
    raise exception 'too many dice (max 200)' using errcode = '22023';
  end if;

  select coalesce(nullif(display_name, ''), username) into v_who from public.profiles where id = v_uid;

  insert into public.dice_rolls
    (user_id, character_id, who, character_name, kind, label, dice, modifier, luck, total, meta, secret)
  values
    (v_uid, p_character, coalesce(v_who, ''), coalesce(v_char, ''), p_kind, left(coalesce(p_label, ''), 120),
     v_dice, p_modifier, p_luck, public.dice_sum(v_dice) + p_modifier + v_flat,
     coalesce(p_meta, '{}'::jsonb), coalesce(p_secret, false))
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.roll_dice(uuid, text, text, jsonb, integer, integer, jsonb, boolean) from public, anon;
grant execute on function public.roll_dice(uuid, text, text, jsonb, integer, integer, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Spend Luck Charges AFTER rolling (the book allows it for tests). Within 15 minutes.
-- ---------------------------------------------------------------------------
create function public.add_luck_to_roll(p_roll bigint, p_luck integer)
returns public.dice_rolls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.dice_rolls;
begin
  if p_luck is null or p_luck < 1 or p_luck > 30 then
    raise exception 'invalid luck' using errcode = '22023';
  end if;
  select * into v_row from public.dice_rolls where id = p_roll for update;
  if not found or (v_row.user_id is distinct from v_uid and not public.is_gm()) then
    raise exception 'roll not found or not allowed' using errcode = '42501';
  end if;
  if v_row.character_id is null or v_row.kind not in ('acerto', 'esquiva', 'teste', 'livre') then
    raise exception 'Não dá para gastar Cargas nesta rolagem' using errcode = '22023';
  end if;
  if v_row.at < now() - interval '15 minutes' then
    raise exception 'Rolagem antiga demais' using errcode = '22023';
  end if;

  perform public.take_luck(v_row.character_id, v_uid, p_luck);

  if v_row.kind in ('acerto', 'esquiva') then
    v_row.dice := v_row.dice || jsonb_build_array(jsonb_build_object(
      'sides', 6, 'sign', 1, 'tag', 'sorte', 'values', public.roll_die_values(p_luck, 6)));
    v_row.total := v_row.total + public.dice_sum(jsonb_build_array(v_row.dice -> -1));
  else
    v_row.total := v_row.total + p_luck;
  end if;

  update public.dice_rolls
  set dice = v_row.dice, total = v_row.total, luck = luck + p_luck
  where id = p_roll
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.add_luck_to_roll(bigint, integer) from public, anon;
grant execute on function public.add_luck_to_roll(bigint, integer) to authenticated;
