-- Phase 6: NPC codex. Everyone sees the NPCs the GM has revealed; the GM's secret notes are
-- GM-only. An NPC can (optionally) be the Confidant of an Arcana: its name then shows on the
-- shared confidant row, whose Rank stays where it always was.

create table public.npcs (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(nome) between 1 and 80),
  grupo       text not null default '' check (char_length(grupo) <= 40),
  arcana      smallint check (arcana between 0 and 21),
  confidente  boolean not null default false,
  retrato     text,
  descricao   text not null default '' check (char_length(descricao) <= 4000),
  -- Hidden until the players meet them.
  oculto      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (not confidente or arcana is not null)
);

-- One Confidant per Arcana.
create unique index npcs_one_confidant_per_arcana on public.npcs (arcana) where confidente;

alter table public.npcs enable row level security;

create policy "npcs: read revealed or gm"
  on public.npcs for select to authenticated
  using (not oculto or (select public.is_gm()));

create policy "npcs: gm writes"
  on public.npcs for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.npcs from anon;

create table public.npc_secrets (
  npc_id      uuid primary key references public.npcs (id) on delete cascade,
  notas       text not null default '' check (char_length(notas) <= 20000),
  updated_at  timestamptz not null default now()
);

alter table public.npc_secrets enable row level security;

create policy "npc_secrets: gm only"
  on public.npc_secrets for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.npc_secrets from anon;

-- A revealed Confidant NPC names its Arcana's shared confidant row.
create function public.npc_sync_confidant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.confidente and not new.oculto then
    update public.confidants set nome = new.nome where arcana = new.arcana and nome is distinct from new.nome;
  end if;
  return new;
end;
$$;

create trigger npcs_sync_confidant
  before insert or update on public.npcs
  for each row execute function public.npc_sync_confidant();

alter publication supabase_realtime add table public.npcs;

-- ---------------------------------------------------------------------------
-- Portraits: private bucket, objects under "<npc_id>/<file>". Players see the portraits of
-- revealed NPCs only; the GM uploads and deletes.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('npc-images', 'npc-images', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create function public.can_see_npc(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm() or exists (
    select 1 from public.npcs n where n.id::text = p_id and not n.oculto
  );
$$;

revoke all on function public.can_see_npc(text) from public, anon;
grant execute on function public.can_see_npc(text) to authenticated;

create policy "npc-images: read"
  on storage.objects for select to authenticated
  using (bucket_id = 'npc-images' and public.can_see_npc((storage.foldername(name))[1]));

create policy "npc-images: gm uploads"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'npc-images' and (select public.is_gm()));

create policy "npc-images: gm replaces"
  on storage.objects for update to authenticated
  using (bucket_id = 'npc-images' and (select public.is_gm()));

create policy "npc-images: gm deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'npc-images' and (select public.is_gm()));
