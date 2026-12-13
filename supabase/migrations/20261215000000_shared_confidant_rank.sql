-- Confidants are fully shared: one list for the party AND one bond rank per confidant (no
-- per-character ranks). The rank moves into confidants; each confidant starts with the
-- highest rank any character had with it.
-- character_confidants is no longer used by the app. It stays until the previous app is gone
-- from production (it still reads it), then a cleanup migration drops it.

alter table public.confidants
  add column rank smallint not null default 0 check (rank between 0 and 100);

update public.confidants c
   set rank = coalesce(
     (select max(b.rank) from public.character_confidants b where b.arcana = c.arcana),
     0);

comment on table public.confidants is
  'The party''s confidants: at most one per Major Arcana (0–21), with the party''s bond rank (0–100).';
comment on table public.character_confidants is
  'Unused since 2026-12-13 (bonds are party-wide, see confidants.rank). Dropped later.';
