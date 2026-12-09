-- Realtime doesn't tell players when an NPC they could see becomes hidden (RLS blocks the
-- new row). A revision counter everyone can read changes on every NPC change, so clients
-- reload the list whenever anything happens.

create table public.codex_state (
  id   integer primary key default 1 check (id = 1),
  rev  bigint not null default 0
);

insert into public.codex_state (id) values (1);

alter table public.codex_state enable row level security;

create policy "codex_state: everyone reads"
  on public.codex_state for select to authenticated using (true);

revoke all on public.codex_state from anon;
revoke insert, update, delete on public.codex_state from authenticated;

create function public.bump_codex_rev()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.codex_state set rev = rev + 1 where id = 1;
  return null;
end;
$$;

create trigger npcs_bump_rev
  after insert or update or delete on public.npcs
  for each statement execute function public.bump_codex_rev();

alter publication supabase_realtime add table public.codex_state;
