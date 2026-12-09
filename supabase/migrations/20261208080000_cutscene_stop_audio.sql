-- Cutscene option: stop the music and the ambience when it starts (instead of pausing the music).

alter table public.playback_state
  add column stop_audio boolean not null default false;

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
    stop_audio  = coalesce(r.stop_audio, p.stop_audio)
  from jsonb_populate_recordset(null::public.playback_state, p_rows) r
  where p.channel = r.channel
  returning p.*;
$$;
