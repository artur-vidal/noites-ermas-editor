-- GM-editable game lists (classes, Persona types, statuses).
-- The book's lists live in the app code; this table stores the table's own additions
-- (custom = true) and which book items the GM has hidden (custom = false, hidden = true).

create table public.list_items (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('classe', 'tipo', 'status')),
  key         text not null check (char_length(key) between 1 and 80),
  custom      boolean not null default true,
  hidden      boolean not null default false,
  -- Definition of a custom item (shape depends on kind; validated by the app).
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (kind, key)
);

comment on table public.list_items is
  'GM additions to and hidden entries of the book lists (classes, types, statuses).';

create function public.touch_list_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger list_items_touch
  before update on public.list_items
  for each row execute function public.touch_list_item();

alter table public.list_items enable row level security;

create policy "list_items: everyone reads"
  on public.list_items for select
  to authenticated
  using (true);

create policy "list_items: gm inserts"
  on public.list_items for insert
  to authenticated
  with check ((select public.is_gm()));

create policy "list_items: gm updates"
  on public.list_items for update
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

create policy "list_items: gm deletes"
  on public.list_items for delete
  to authenticated
  using ((select public.is_gm()));

revoke all on public.list_items from anon;

alter publication supabase_realtime add table public.list_items;
