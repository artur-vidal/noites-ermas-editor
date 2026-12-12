-- Players mark days too. Their marks are always public (never hidden) and carry who made them;
-- a player changes or removes only her own marks. The GM keeps full control of every mark.

alter table public.calendar_marks
  add column autor uuid references public.profiles (id) on delete set null,
  add column autor_nome text not null default '' check (char_length(autor_nome) <= 60);

comment on column public.calendar_marks.autor is 'Who made the mark (null: older GM marks).';
comment on column public.calendar_marks.autor_nome is
  'The author''s name when the mark was made, so players see it without reading profiles.';

-- The author is always the caller, whatever the client sends.
create function public.calendar_mark_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.autor := (select auth.uid());
    new.autor_nome := coalesce(
      (select coalesce(nullif(p.display_name, ''), p.username)
         from public.profiles p where p.id = new.autor),
      '');
  else
    new.autor := old.autor;
    new.autor_nome := old.autor_nome;
  end if;
  return new;
end;
$$;

revoke execute on function public.calendar_mark_author() from public, anon, authenticated;

create trigger calendar_marks_author
  before insert or update on public.calendar_marks
  for each row execute function public.calendar_mark_author();

drop policy "calendar_marks: gm writes" on public.calendar_marks;

create policy "calendar_marks: gm or player inserts"
  on public.calendar_marks for insert to authenticated
  with check ((select public.is_gm()) or not oculta);

create policy "calendar_marks: gm or author updates"
  on public.calendar_marks for update to authenticated
  using ((select public.is_gm()) or autor = (select auth.uid()))
  with check ((select public.is_gm()) or (autor = (select auth.uid()) and not oculta));

create policy "calendar_marks: gm or author deletes"
  on public.calendar_marks for delete to authenticated
  using ((select public.is_gm()) or autor = (select auth.uid()));
