-- Handouts can go to everyone (destinatarios null) or to chosen players only.

alter table public.handouts add column destinatarios uuid[];

drop policy "handouts: read sent or gm" on public.handouts;

create policy "handouts: read sent to me or gm"
  on public.handouts for select to authenticated
  using (
    (select public.is_gm())
    or (sent_at is not null
        and (destinatarios is null or (select auth.uid()) = any (destinatarios)))
  );

create or replace function public.can_see_handout(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_gm() or exists (
    select 1 from public.handouts h
    where h.id::text = p_id
      and h.sent_at is not null
      and (h.destinatarios is null or (select auth.uid()) = any (h.destinatarios))
  );
$$;
