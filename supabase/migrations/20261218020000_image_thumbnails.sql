-- Small copies of handout images and NPC portraits for lists. The GM's handout list showed six
-- 1600 px images (2 MB) as 48 px thumbnails, the NPC list every portrait in full. New uploads
-- also store a thumbnail (shorter side 192 px, same folder, so the same storage rules apply);
-- rows without one (older uploads) keep showing the full image.
alter table public.handouts add column imagem_thumb text;
alter table public.npcs add column retrato_thumb text;
