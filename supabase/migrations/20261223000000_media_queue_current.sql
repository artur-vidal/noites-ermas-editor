-- The music queue becomes a playlist: playing an item no longer takes it out of the queue.
-- `queue_current` is the id of the queue item playing now (null: a track played from the
-- library, outside the queue). What comes next is the item after it; after the last one,
-- the first again when the loop button repeats the queue.
--
-- Old clients keep working: set_playback only touches the column when a row names it.

alter table public.playback_state
  add column queue_current text check (queue_current is null or length(queue_current) <= 64);

create or replace function public.set_playback(p_rows jsonb)
returns setof public.playback_state
language sql
security invoker
set search_path = ''
as $$
  update public.playback_state p set
    asset_id      = r.asset_id,
    status        = r.status,
    token         = r.token,
    started_at    = r.started_at,
    offset_ms     = r.offset_ms,
    loop          = r.loop,
    volume        = r.volume,
    fade_in_ms    = r.fade_in_ms,
    fade_out_ms   = r.fade_out_ms,
    transition    = r.transition,
    start_with    = r.start_with,
    stop_audio    = coalesce(r.stop_audio, p.stop_audio),
    from_ms       = case when e ? 'from_ms' then r.from_ms else p.from_ms end,
    to_ms         = case when e ? 'to_ms' then r.to_ms else p.to_ms end,
    loop_mode     = coalesce(r.loop_mode, p.loop_mode),
    queue         = coalesce(r.queue, p.queue),
    queue_current = case when e ? 'queue_current' then r.queue_current else p.queue_current end
  from jsonb_array_elements(p_rows) as e,
       jsonb_populate_record(null::public.playback_state, e) as r
  where p.channel = r.channel
  returning p.*;
$$;

-- Players may read (and download) the queue's NEXT track, so it starts seamlessly: the item
-- after the current one (the first, when nothing of the queue plays or it starts over).
create or replace function public.media_visible(p_asset uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm()
      or p_kind = 'sfx'
      or exists (select 1 from public.playback_state p where p.asset_id = p_asset)
      or exists (
        select 1
        from public.playback_state p
        cross join lateral (
          -- 1-based position of the current item = 0-based index of the next one (0: none).
          select coalesce(
            (select o.n from jsonb_array_elements(p.queue) with ordinality as o(item, n)
             where o.item ->> 'id' = p.queue_current),
            0) as at
        ) c
        cross join lateral (
          select case
            when c.at < jsonb_array_length(p.queue) then p.queue -> c.at::int
            when p.loop_mode = 'queue' then p.queue -> 0
          end as item
        ) nx
        where nx.item ->> 'asset_id' = p_asset::text
      );
$$;
