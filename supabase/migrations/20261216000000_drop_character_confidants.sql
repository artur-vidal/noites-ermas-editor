-- Cleanup: per-character confidant bonds are gone for good (confidants and their rank are
-- party-wide since 20261215000000_shared_confidant_rank, and the app that read this table is
-- no longer in production). Dropping the table also drops its trigger, policies and its place
-- in the realtime publication.

drop table public.character_confidants;
