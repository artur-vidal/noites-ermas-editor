-- The GM's log of what earned each character Social Skill points ("Estudou na biblioteca:
-- +2 Conhecimento"). GM only: players never see it. The app adds the points to the sheet
-- when an activity is logged and takes them back when it is removed.

create table public.social_activities (
  id            uuid primary key default gen_random_uuid(),
  character_id  uuid not null references public.characters (id) on delete cascade,
  dia           date,
  atividade     text not null check (char_length(atividade) between 1 and 200),
  habilidade    text not null
                check (habilidade in ('conhecimento', 'disciplina', 'empatia', 'charme', 'expressao', 'coragem')),
  pontos        smallint not null check (pontos between -99 and 99 and pontos <> 0),
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid()
);

comment on table public.social_activities is
  'GM-only log of activities that gave a character Social Skill points.';

create index social_activities_character_idx on public.social_activities (character_id, created_at);

alter table public.social_activities enable row level security;

create policy "social_activities: gm only"
  on public.social_activities for all to authenticated
  using ((select public.is_gm())) with check ((select public.is_gm()));

revoke all on public.social_activities from anon;
