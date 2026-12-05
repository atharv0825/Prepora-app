-- Live voice examiner monthly minutes (20261231090000_live_voice_monthly_minutes.sql):
-- the plan limit, live_voice_seconds_used (each session capped at its allowed length, this month
-- only) and get_my_live_voice for the signed-in student.
begin;
select plan(12);

-- ── Plan limit ──────────────────────────────────────────────────────────────────────────────
select results_eq(
  $$ select id::text, (limits->>'live_voice_minutes')::int from public.plans order by id $$,
  $$ values ('free', 0), ('gold', 0), ('platinum', 120) $$,
  'live voice minutes a month: Platinum 120, the others none');
select ok(not public.plan_limits_valid((select limits from public.plans where id = 'platinum') - 'live_voice_minutes'),
  'live_voice_minutes is required');
select ok(not public.plan_limits_valid((select limits from public.plans where id = 'platinum') || '{"live_voice_minutes": -1}'),
  'live_voice_minutes is a whole number ≥ 0');

-- ── Privileges ──────────────────────────────────────────────────────────────────────────────
select function_privs_are('public', 'live_voice_seconds_used', array['uuid'], 'authenticated', array[]::text[],
  'students can''t read anyone''s live seconds directly');
select function_privs_are('public', 'live_voice_seconds_used', array['uuid'], 'service_role', array['EXECUTE'],
  'the service role can (examiner-live)');
select function_privs_are('public', 'get_my_live_voice', array[]::text[], 'anon', array[]::text[],
  'signed-out visitors can''t call get_my_live_voice');

-- ── Seconds used this month ─────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values ('e1000000-0000-0000-0000-000000000001', 'minutes@prepora.test');
insert into public.profiles (id, plan) values ('e1000000-0000-0000-0000-000000000001', 'platinum')
on conflict (id) do update set plan = excluded.plan;

select is(public.live_voice_seconds_used('e1000000-0000-0000-0000-000000000001'), 0, 'nothing used yet');

-- Times are relative to the start of this month (UTC), so the test works on any day.
create temp table m as select (public.allowance_period_start()::timestamp at time zone 'UTC') as p;
insert into public.speaking_sessions (user_id, mode, live_started_at, live_ended_at, live_max_seconds)
select 'e1000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p, p + interval '12 minutes', 1200 from m   -- 720 s
union all
select 'e1000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p, p + interval '30 minutes', 600 from m    -- ran on: capped at 600 s
union all
select 'e1000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p - interval '1 day', p - interval '1 day' + interval '15 minutes', 1200 from m; -- last month

select is(public.live_voice_seconds_used('e1000000-0000-0000-0000-000000000001'), 1320,
  'this month only, each session capped at its allowed length (720 + 600)');

-- A session that never stopped counts up to its allowed length.
insert into public.speaking_sessions (user_id, mode, live_started_at, live_max_seconds)
select 'e1000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p, 300 from m;
select ok(public.live_voice_seconds_used('e1000000-0000-0000-0000-000000000001') between 1320 and 1620,
  'a session still running counts at most its allowed 300 s');

-- ── get_my_live_voice ───────────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e1000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
create temp table mine as select public.get_my_live_voice() as v;
reset role;
select is((select (v ->> 'limit_minutes')::int from mine), 120, 'the student sees their 120-minute limit');
select ok((select (v ->> 'used_seconds')::int from mine) >= 1320, '…and the seconds used this month');
select is((select (v ->> 'resets_at')::timestamptz from mine),
  ((public.allowance_period_start() + interval '1 month')::timestamp at time zone 'UTC'),
  '…and when they come back (the 1st of next month, UTC)');

select * from finish();
rollback;
