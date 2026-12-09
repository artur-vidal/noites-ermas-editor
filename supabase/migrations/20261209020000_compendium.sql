-- Phase 6: compendium (spells, equipment, items, later Personas/Shadows).
--
-- The repo is public, so the book's content never goes to git: the GM imports a JSON file
-- (built from private/ on their PC) through the app, or `npm run compendium:seed` locally.

create table public.compendium (
  id          text primary key check (char_length(id) <= 160),
  kind        text not null check (kind in ('magia', 'arma', 'armadura', 'acessorio', 'item', 'persona')),
  nome        text not null check (char_length(nome) <= 120),
  fonte       text not null default '' check (char_length(fonte) <= 80),
  pagina      integer,
  dados       jsonb not null default '{}'::jsonb,
  -- Lowercase, accent-free text of the whole entry, for search.
  busca       text not null default '',
  updated_at  timestamptz not null default now()
);

create index compendium_kind_nome_idx on public.compendium (kind, nome);

alter table public.compendium enable row level security;

create policy "compendium: everyone reads"
  on public.compendium for select
  to authenticated
  using (true);

create policy "compendium: gm writes"
  on public.compendium for all
  to authenticated
  using ((select public.is_gm()))
  with check ((select public.is_gm()));

revoke all on public.compendium from anon;
