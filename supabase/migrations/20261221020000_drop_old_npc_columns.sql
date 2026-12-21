-- Cleanup after the release of NPC groups and shared NPC sheets (dd8133e): the site no longer
-- reads the old single-value columns.
--
--   npcs.grupo            replaced by npcs.grupos (20261221010000_npc_groups)
--   characters.npc_id     replaced by npc_sheet_links (20261221000000_npc_sheet_links)

drop trigger npcs_sync_grupo on public.npcs;
drop function public.npc_sync_grupo();
alter table public.npcs drop column grupo;

drop index public.characters_one_sheet_per_npc;
alter table public.characters
  drop constraint characters_npc_link_needs_npc_sheet,
  drop column npc_id;
