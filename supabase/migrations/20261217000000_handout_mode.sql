-- Handouts show in one of two layouts: an "item" (tilted image beside the text) or a "ser"
-- (a being: image on top, text below). Existing handouts become items.

alter table public.handouts
  add column modo text not null default 'item' check (modo in ('item', 'ser'));
