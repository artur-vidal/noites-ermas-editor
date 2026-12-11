-- Redesign (docs/REDESIGN.md §7): per-account preferences, set from Minha conta.
--   theme              'dark' (Noite) or 'light' (Dia); null = not chosen (the app uses Noite).
--   sidebar_collapsed  start with the bookmark strip collapsed.
-- Players can't update profiles directly (only the GM can), so they change their own
-- preferences through set_my_preferences(), which touches nothing else.

alter table public.profiles
  add column theme text check (theme in ('dark', 'light')),
  add column sidebar_collapsed boolean not null default false;

comment on column public.profiles.theme is 'Interface theme chosen in Minha conta: dark (Noite) or light (Dia).';
comment on column public.profiles.sidebar_collapsed is 'Start with the sidebar collapsed (Minha conta).';

create function public.set_my_preferences(
  p_theme text default null,
  p_sidebar_collapsed boolean default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_theme is not null and p_theme not in ('dark', 'light') then
    raise exception 'invalid theme' using errcode = '22023';
  end if;
  update public.profiles
     set theme = coalesce(p_theme, theme),
         sidebar_collapsed = coalesce(p_sidebar_collapsed, sidebar_collapsed)
   where id = (select auth.uid());
end;
$$;

comment on function public.set_my_preferences(text, boolean) is
  'Saves the caller''s own interface preferences; null arguments keep the current value.';

revoke all on function public.set_my_preferences(text, boolean) from public, anon;
grant execute on function public.set_my_preferences(text, boolean) to authenticated;
