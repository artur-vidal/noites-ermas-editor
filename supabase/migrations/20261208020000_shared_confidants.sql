-- Confidants are shared by the whole party (one per Arcana), not stored per sheet.
-- Everyone logged in can read them; only the GM edits.

create table public.confidants (
  arcana      smallint primary key check (arcana between 0 and 21),
  nome        text not null default '' check (char_length(nome) <= 80),
  rank        smallint check (rank between 0 and 99),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);

comment on table public.confidants is 'Party-wide confidants, one row per Major Arcana (0–21).';

insert into public.confidants (arcana)
select generate_series(0, 21);

create function public.touch_confidant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger confidants_touch
  before update on public.confidants
  for each row execute function public.touch_confidant();

alter table public.confidants enable row level security;

create policy "confidants: everyone reads"
  on public.confidants for select
  to authenticated
  using (true);

create policy "confidants: gm updates"
  on public.confidants for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

-- Rows are fixed (one per Arcana): no inserts or deletes from the app.
revoke all on public.confidants from anon;
revoke insert, delete on public.confidants from authenticated;

alter publication supabase_realtime add table public.confidants;
