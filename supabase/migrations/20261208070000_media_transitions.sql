-- Media rules and transitions:
--   * fades (in at the start of a track, out at stop / natural end / when replaced),
--   * how one music replaces another (crossfade, or fade out then in),
--   * music that starts together with a cutscene (`start_with = 'video'`),
--   * a revision number so clients can drop out-of-order realtime echoes,
--   * one call that changes several channels atomically (e.g. music starts + ambience stops).

alter table public.playback_state
  add column fade_in_ms  integer not null default 0 check (fade_in_ms between 0 and 30000),
  add column fade_out_ms integer not null default 0 check (fade_out_ms between 0 and 30000),
  add column transition  text not null default 'crossfade' check (transition in ('crossfade', 'sequence')),
  add column start_with  text check (start_with in ('video')),
  add column rev         bigint not null default 0;

update public.playback_state set fade_in_ms = 1500, fade_out_ms = 1500 where channel = 'music';
update public.playback_state set fade_in_ms = 2000, fade_out_ms = 2000 where channel = 'ambience';

create function public.playback_state_rev()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.rev := old.rev + 1;
  return new;
end;
$$;

create trigger playback_state_rev
  before update on public.playback_state
  for each row execute function public.playback_state_rev();

-- Full rows in, updated rows out. Runs as the caller, so RLS still allows only the GM.
create function public.set_playback(p_rows jsonb)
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
    start_with  = r.start_with
  from jsonb_populate_recordset(null::public.playback_state, p_rows) r
  where p.channel = r.channel
  returning p.*;
$$;

revoke all on function public.set_playback(jsonb) from public, anon;
grant execute on function public.set_playback(jsonb) to authenticated;
