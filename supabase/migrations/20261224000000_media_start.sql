-- Each music track has its own start ("Início"), set by the GM in the points editor (to skip
-- the silence a file may begin with). Everything that plays "from the start" — the whole
-- track, an area from "Início", a loop of either, the queue — starts there.
--
-- Old clients don't select the column and keep playing from 0:00.

alter table public.media_assets
  add column start_ms double precision not null default 0 check (start_ms >= 0);
