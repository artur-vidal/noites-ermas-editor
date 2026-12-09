-- Phase 6: handouts. The GM prepares an image + title + description and sends it; players see
-- it pop up on their screen. Players can only read handouts that were sent.

create table public.handouts (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null check (char_length(titulo) between 1 and 120),
  descricao   text not null default '' check (char_length(descricao) <= 4000),
  imagem      text,
  -- Last time it was sent (sending again shows it again). Null = draft.
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);

alter table public.handouts enable row level security;

create policy "handouts: read sent or gm"
  on public.handouts for select to authenticated
  using (sent_at is not null or (select public.is_gm()));

create policy "handouts: gm writes"
  on public.handouts for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.handouts from anon;

alter publication supabase_realtime add table public.handouts;

-- Images: private bucket, objects under "<handout_id>/<file>"; players read sent ones only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('handout-images', 'handout-images', false, 4194304, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create function public.can_see_handout(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm() or exists (
    select 1 from public.handouts h where h.id::text = p_id and h.sent_at is not null
  );
$$;

revoke all on function public.can_see_handout(text) from public, anon;
grant execute on function public.can_see_handout(text) to authenticated;

create policy "handout-images: read"
  on storage.objects for select to authenticated
  using (bucket_id = 'handout-images' and public.can_see_handout((storage.foldername(name))[1]));

create policy "handout-images: gm uploads"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'handout-images' and (select public.is_gm()));

create policy "handout-images: gm replaces"
  on storage.objects for update to authenticated
  using (bucket_id = 'handout-images' and (select public.is_gm()));

create policy "handout-images: gm deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'handout-images' and (select public.is_gm()));
