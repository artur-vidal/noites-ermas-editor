-- Music library folders (GM only). The library has a root holding folders and loose tracks in
-- one order; a folder holds tracks (one level, no folders inside folders). Deleting a folder
-- leaves its tracks in the root.

create table public.media_folders (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.media_folders enable row level security;

-- Only the GM organizes (and sees) the library's folders.
create policy "media_folders: only the GM"
  on public.media_folders for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.media_folders from anon;

alter publication supabase_realtime add table public.media_folders;

alter table public.media_assets
  add column folder_id uuid references public.media_folders (id) on delete set null;

create index media_assets_folder_idx on public.media_assets (folder_id);

-- One call for a new root order: folders and loose tracks, given in order as
-- [{"id": "<uuid>", "folder": true|false}, ...]. Runs as the caller: RLS lets only the GM.
create function public.reorder_media_root(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.media_folders f
  set sort_order = o.n - 1
  from jsonb_array_elements(p_items) with ordinality as o(item, n)
  where (o.item ->> 'folder')::boolean and f.id = (o.item ->> 'id')::uuid;

  update public.media_assets a
  set sort_order = o.n - 1
  from jsonb_array_elements(p_items) with ordinality as o(item, n)
  where not (o.item ->> 'folder')::boolean and a.id = (o.item ->> 'id')::uuid;
end;
$$;

revoke all on function public.reorder_media_root(jsonb) from public, anon;
grant execute on function public.reorder_media_root(jsonb) to authenticated;
