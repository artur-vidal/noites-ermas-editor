-- usage_report(): the GM's Consumo page. Players and visitors can't read it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'mestre@noites-ermas.local', '{"username":"mestre"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'ana@noites-ermas.local',    '{"username":"ana"}');
update public.profiles set role = 'gm' where username = 'mestre';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok($$select public.usage_report()$$, '42501', 'only the GM', 'players cannot read it');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select ok((public.usage_report() ->> 'database_bytes')::bigint > 0, 'the database size');
select ok(jsonb_array_length(public.usage_report() -> 'tables') between 1 and 10,
  'at most the 10 largest tables');
select ok(exists (
  select 1 from jsonb_array_elements(public.usage_report() -> 'buckets') b where b ->> 'id' = 'media'
), 'every bucket, empty ones too');
select is(jsonb_typeof(public.usage_report() -> 'largest_files'), 'array', 'the largest files');

reset role;
set local role anon;
select throws_ok($$select public.usage_report()$$, '42501', null, 'visitors cannot call it');

select * from finish();
rollback;
