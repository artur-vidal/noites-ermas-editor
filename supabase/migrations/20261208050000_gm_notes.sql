-- GM-only notes about each character (players never see them).
create table public.gm_notes (
  character_id uuid primary key references public.characters (id) on delete cascade,
  body         text not null default '' check (char_length(body) <= 20000),
  updated_at   timestamptz not null default now()
);

alter table public.gm_notes enable row level security;

create policy "gm_notes: gm reads"
  on public.gm_notes for select
  to authenticated
  using ((select public.is_gm()));

create policy "gm_notes: gm inserts"
  on public.gm_notes for insert
  to authenticated
  with check ((select public.is_gm()));

create policy "gm_notes: gm updates"
  on public.gm_notes for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

create policy "gm_notes: gm deletes"
  on public.gm_notes for delete
  to authenticated
  using ((select public.is_gm()));

revoke all on public.gm_notes from anon;

create trigger gm_notes_touch
  before update on public.gm_notes
  for each row execute function public.touch_list_item();
