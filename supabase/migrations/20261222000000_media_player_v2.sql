-- Media player v2:
--   * the GM orders each library (music, ambience, effects, cutscenes) by hand: `sort_order`;
--   * music tracks keep playback points (named start positions; two in a row make an area)
--     and a coarse waveform (`peaks`, 0–100) drawn by the player;
--   * the music channel plays one item at a time — a whole track, a track from a point, or an
--     area — given by `from_ms` / `to_ms`, followed by a shared queue, with a three-state loop
--     (off / repeat the queue / repeat this item);
--   * players may read the queue's NEXT track (and download it) so it starts seamlessly; the
--     rest of the queue stays secret, as before.
--
-- Old clients keep working: set_playback only touches the new columns when a row names them.

-- 1. Library ----------------------------------------------------------------------------

alter table public.media_assets
  add column sort_order integer not null default 0,
  add column peaks smallint[]
    check (peaks is null or cardinality(peaks) <= 400),
  add column points jsonb not null default '[]'::jsonb
    check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) <= 64
           and pg_column_size(points) <= 8192);

update public.media_assets m
set sort_order = s.n
from (
  select id, (row_number() over (partition by kind order by title, created_at) - 1)::int as n
  from public.media_assets
) s
where m.id = s.id;

drop index if exists public.media_assets_kind_idx;
create index media_assets_kind_idx on public.media_assets (kind, sort_order);

-- One call for a new order (arrows, drag and drop). Runs as the caller: RLS lets only the GM.
create function public.reorder_media(p_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.media_assets a
  set sort_order = o.n - 1
  from unnest(p_ids) with ordinality as o(id, n)
  where a.id = o.id;
$$;

revoke all on function public.reorder_media(uuid[]) from public, anon;
grant execute on function public.reorder_media(uuid[]) to authenticated;

-- 2. Music channel: item range, queue, loop mode -----------------------------------------

alter table public.playback_state
  add column from_ms   double precision check (from_ms is null or from_ms >= 0),
  add column to_ms     double precision check (to_ms is null or to_ms > coalesce(from_ms, 0)),
  add column loop_mode text not null default 'queue'
    check (loop_mode in ('off', 'queue', 'one')),
  add column queue     jsonb not null default '[]'::jsonb
    check (jsonb_typeof(queue) = 'array' and jsonb_array_length(queue) <= 100
           and pg_column_size(queue) <= 16384);

-- Looping music used to repeat the track: with an empty queue, "repeat the queue" does that.
update public.playback_state
set loop_mode = case when loop then 'queue' else 'off' end
where channel = 'music';

create or replace function public.set_playback(p_rows jsonb)
returns setof public.playback_state
language sql
security invoker
set search_path = ''
as $$
  update public.playback_state p set
    asset_id    = r.asset_id,
    status      = r.status,
    token       = r.token,
    started_at  = r.started_at,
    offset_ms   = r.offset_ms,
    loop        = r.loop,
    volume      = r.volume,
    fade_in_ms  = r.fade_in_ms,
    fade_out_ms = r.fade_out_ms,
    transition  = r.transition,
    start_with  = r.start_with,
    stop_audio  = coalesce(r.stop_audio, p.stop_audio),
    from_ms     = case when e ? 'from_ms' then r.from_ms else p.from_ms end,
    to_ms       = case when e ? 'to_ms' then r.to_ms else p.to_ms end,
    loop_mode   = coalesce(r.loop_mode, p.loop_mode),
    queue       = coalesce(r.queue, p.queue)
  from jsonb_array_elements(p_rows) as e,
       jsonb_populate_record(null::public.playback_state, e) as r
  where p.channel = r.channel
  returning p.*;
$$;

-- 3. Visibility: the queue's next track too ----------------------------------------------

create or replace function public.media_visible(p_asset uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm()
      or p_kind = 'sfx'
      or exists (
        select 1 from public.playback_state p
        where p.asset_id = p_asset or p.queue -> 0 ->> 'asset_id' = p_asset::text
      );
$$;
