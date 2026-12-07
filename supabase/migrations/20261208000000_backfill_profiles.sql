-- Create profiles for auth users that existed before the profiles trigger
-- (e.g. a GM account added in the dashboard before the first deploy).
insert into public.profiles (id, username, display_name)
select
  u.id,
  lower(coalesce(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1))),
  coalesce(u.raw_user_meta_data ->> 'display_name', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;
