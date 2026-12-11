-- Compendium entries the GM keeps hidden from the players (a surprise Shadow, an item not found
-- yet). Every entry starts revealed; the GM sees hidden ones and toggles them.

alter table public.compendium add column oculto boolean not null default false;

drop policy "compendium: everyone reads" on public.compendium;

create policy "compendium: read revealed or gm"
  on public.compendium for select
  to authenticated
  using (not oculto or (select public.is_gm()));
