-- Phase 5: media library, synchronized playback state and a shared clock.

-- ---------------------------------------------------------------------------
-- Clock: clients estimate their offset to the server clock (NTP-style) so they can
-- start playback at the same instant.
-- ---------------------------------------------------------------------------
create function public.server_time()
returns double precision
language sql
volatile
set search_path = ''
as $$ select extract(epoch from clock_timestamp()) * 1000 $$;

revoke all on function public.server_time() from public, anon;
grant execute on function public.server_time() to authenticated;

-- ---------------------------------------------------------------------------
-- Media library (files live in the private `media` bucket).
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('music', 'ambience', 'sfx', 'video')),
  title        text not null check (char_length(title) between 1 and 120),
  storage_path text not null unique,
  duration_ms  integer check (duration_ms >= 0),
  size_bytes   bigint check (size_bytes >= 0),
  created_at   timestamptz not null default now()
);

create index media_assets_kind_idx on public.media_assets (kind, title);

alter table public.media_assets enable row level security;

create policy "media_assets: everyone reads"
  on public.media_assets for select to authenticated using (true);
create policy "media_assets: gm inserts"
  on public.media_assets for insert to authenticated with check ((select public.is_gm()));
create policy "media_assets: gm updates"
  on public.media_assets for update to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));
create policy "media_assets: gm deletes"
  on public.media_assets for delete to authenticated using ((select public.is_gm()));

revoke all on public.media_assets from anon;

-- ---------------------------------------------------------------------------
-- Playback state, one row per channel. Clients derive the current position from
-- `started_at` (server ms when `offset_ms` was playing) — late joiners land in the right spot.
--   status: idle → preparing (clients load, report ready) → playing ⇄ paused → idle
-- ---------------------------------------------------------------------------
create table public.playback_state (
  channel     text primary key check (channel in ('music', 'ambience', 'video')),
  asset_id    uuid references public.media_assets (id) on delete set null,
  status      text not null default 'idle' check (status in ('idle', 'preparing', 'playing', 'paused')),
  -- Changes on every new "prepare", so ready reports for an old request are ignored.
  token       uuid,
  started_at  double precision,
  offset_ms   double precision not null default 0,
  loop        boolean not null default true,
  volume      real not null default 1 check (volume between 0 and 1),
  updated_at  timestamptz not null default now()
);

insert into public.playback_state (channel, loop) values ('music', true), ('ambience', true), ('video', false);

alter table public.playback_state enable row level security;

create policy "playback_state: everyone reads"
  on public.playback_state for select to authenticated using (true);
create policy "playback_state: gm updates"
  on public.playback_state for update to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.playback_state from anon;
revoke insert, delete on public.playback_state from authenticated;

create trigger playback_state_touch
  before update on public.playback_state
  for each row execute function public.touch_list_item();

alter publication supabase_realtime add table public.playback_state;
alter publication supabase_realtime add table public.media_assets;

-- ---------------------------------------------------------------------------
-- Storage: private bucket; any logged-in user reads (signed URLs), only the GM writes.
-- 50 MB per file (free plan limit).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', false, 52428800,
  array['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/aac', 'audio/mp4', 'video/mp4', 'video/webm']
)
on conflict (id) do nothing;

create policy "media: logged-in users read"
  on storage.objects for select to authenticated
  using (bucket_id = 'media');
create policy "media: gm uploads"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select public.is_gm()));
create policy "media: gm replaces"
  on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select public.is_gm()));
create policy "media: gm deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select public.is_gm()));
