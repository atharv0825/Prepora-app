-- Live voice extra minutes (20270101090000_live_voice_extra_minutes.sql): the premium_voice_extra
-- hold, live_voice_credits_for(seconds, extra), extra sessions not counting against the included
-- minutes, and extra_available in get_my_live_voice.
begin;
select plan(10);

-- ── credit_costs ────────────────────────────────────────────────────────────────────────────
select results_eq(
  $$ select credits, required_feature, is_active from public.credit_costs where action_key = 'premium_voice_extra' $$,
  $$ values (25, 'premium_voice'::text, true) $$,
  'premium_voice_extra holds a whole 12-minute session at the extra rate, Platinum only');

-- ── live_voice_credits_for(seconds, extra) ──────────────────────────────────────────────────────
select results_eq(
  $$ select public.live_voice_credits_for(s, false) from unnest(array[0, 180, 181, 720, 1200, 5000]) as s $$,
  $$ values (1), (5), (6), (20), (20), (20) $$,
  'included minutes: by the time used, 20 for 12 minutes, rounded up, at least 1');
select results_eq(
  $$ select public.live_voice_credits_for(s, true) from unnest(array[0, 180, 181, 720, 1200, 5000]) as s $$,
  $$ values (1), (7), (7), (25), (25), (25) $$,
  'extra minutes: by the time used, 25 for 12 minutes, rounded up, at least 1');
select is(public.live_voice_credits_for(720, null), 20, 'null extra counts as included');
select function_privs_are('public', 'live_voice_credits_for', array['integer', 'boolean'], 'anon', array[]::text[],
  'signed-out visitors can''t call live_voice_credits_for(seconds, extra)');

-- ── Extra sessions don't use included minutes ───────────────────────────────────────────────
insert into auth.users (id, email) values ('e2000000-0000-0000-0000-000000000001', 'extra@prepora.test');
insert into public.profiles (id, plan) values ('e2000000-0000-0000-0000-000000000001', 'platinum')
on conflict (id) do update set plan = excluded.plan;

create temp table m as select (public.allowance_period_start()::timestamp at time zone 'UTC') as p;
insert into public.speaking_sessions (user_id, mode, live_started_at, live_ended_at, live_max_seconds, live_extra)
select 'e2000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p, p + interval '12 minutes', 1200, false from m
union all
select 'e2000000-0000-0000-0000-000000000001'::uuid, 'full_test'::public.speaking_session_mode, p, p + interval '15 minutes', 1200, true from m;

select is(public.live_voice_seconds_used('e2000000-0000-0000-0000-000000000001'), 720,
  'only included sessions count (the 15-minute extra one doesn''t)');
select col_default_is('public', 'speaking_sessions', 'live_extra', 'false', 'sessions are included by default');

-- ── get_my_live_voice: extra_available ──────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e2000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
create temp table on_now as select public.get_my_live_voice() as v;
reset role;
update public.credit_costs set is_active = false where action_key = 'premium_voice_extra';
set local role authenticated;
create temp table off_now as select public.get_my_live_voice() as v;
reset role;

select is((select (v ->> 'extra_available')::boolean from on_now), true, 'extra minutes available while premium_voice_extra is on');
select is((select (v ->> 'extra_available')::boolean from off_now), false, '…and not once an admin turns it off');
select is((select (v ->> 'used_seconds')::int from on_now), 720, 'used_seconds counts included minutes only');

select * from finish();
rollback;
