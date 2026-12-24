-- Each music track also has its own end ("Fim"), set by the GM in the points editor. Nothing
-- plays after it: whatever plays "to the end" — the whole track, from a point, an area to
-- "Fim", a loop of any of them — stops (or repeats) there. Null: the track's own end.
--
-- Old clients don't select the column and keep playing to the file's end.

alter table public.media_assets
  add column end_ms double precision
    check (end_ms is null or end_ms > start_ms);
