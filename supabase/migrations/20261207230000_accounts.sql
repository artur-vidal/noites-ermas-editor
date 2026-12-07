-- Phase 1: accounts, roles and per-player access rules.
--
-- Login uses Supabase Auth with a synthetic e-mail: username "ana" signs in as
-- "ana@noites-ermas.local". Public sign-up is disabled; accounts are created by the GM
-- through the `admin-users` Edge Function (service role).

-- ---------------------------------------------------------------------------
-- Roles and profiles
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('gm', 'player');

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null unique
                 check (username ~ '^[a-z0-9][a-z0-9_.-]{1,30}[a-z0-9]$'),
  display_name text not null default ''
                 check (char_length(display_name) <= 60),
  role         public.app_role not null default 'player',
  created_at   timestamptz not null default now()
);

comment on table public.profiles is 'One row per login. role = gm | player.';

-- True when the current request comes from a GM. SECURITY DEFINER so it can read
-- profiles without recursing through the profiles RLS policies.
create function public.is_gm()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'gm'
  );
$$;

revoke all on function public.is_gm() from public, anon;
grant execute on function public.is_gm() to authenticated;

-- Create the profile automatically whenever an auth user is created.
-- Username comes from user metadata, falling back to the e-mail's local part.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    lower(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1))),
    coalesce(new.raw_user_meta_data ->> 'display_name', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

-- Players see only their own profile; the GM sees everyone.
create policy "profiles: read own or gm"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or (select public.is_gm()));

-- Only the GM edits profiles (roles included). Players can't promote themselves.
create policy "profiles: gm updates"
  on public.profiles for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

-- ---------------------------------------------------------------------------
-- Characters (sheet contents arrive in Phase 2; the access rules start now)
-- ---------------------------------------------------------------------------

create table public.characters (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  name        text not null default 'Novo personagem' check (char_length(name) <= 80),
  data        jsonb not null default '{}'::jsonb,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);

create index characters_owner_id_idx on public.characters (owner_id);

create function public.touch_character()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger characters_touch
  before update on public.characters
  for each row execute function public.touch_character();

alter table public.characters enable row level security;

create policy "characters: read own or gm"
  on public.characters for select
  to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_gm()));

create policy "characters: update own or gm"
  on public.characters for update
  to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_gm()))
  with check (owner_id = (select auth.uid()) or (select public.is_gm()));

-- Only the GM creates or deletes characters (and assigns them to players).
create policy "characters: gm inserts"
  on public.characters for insert
  to authenticated
  with check ((select public.is_gm()));

create policy "characters: gm deletes"
  on public.characters for delete
  to authenticated
  using ((select public.is_gm()));

-- A player may edit everything on their sheet, but not hand it to someone else.
create function public.guard_character_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id and not public.is_gm() then
    raise exception 'Only the GM can change a character''s owner';
  end if;
  return new;
end;
$$;

create trigger characters_guard_owner
  before update on public.characters
  for each row execute function public.guard_character_owner();

-- Anonymous visitors get nothing.
revoke all on public.profiles, public.characters from anon;

-- ---------------------------------------------------------------------------
-- Keep-alive: a trivial query the GitHub Action can call with the publishable key,
-- so the database itself registers activity on the free plan.
-- ---------------------------------------------------------------------------

create function public.ping()
returns integer
language sql
stable
set search_path = ''
as $$ select 1 $$;

grant execute on function public.ping() to anon, authenticated;
