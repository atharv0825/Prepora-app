-- M10: the live voice examiner charged by time (20261221090000_live_voice_by_time.sql):
-- live_voice_credits, settle_credits (partial refund) and the daily cap counting what was kept.
begin;
select plan(16);

insert into auth.users (id, email) values ('d1000000-0000-0000-0000-000000000001', 'voice@prepora.test');
insert into public.profiles (id, plan) values ('d1000000-0000-0000-0000-000000000001', 'platinum')
on conflict (id) do update set plan = excluded.plan;
select public.grant_credits('d1000000-0000-0000-0000-000000000001', 'admin', 50, now() + interval '30 days');

create temp table b0 as select public.credit_balance('d1000000-0000-0000-0000-000000000001') as v;
-- The balance relative to the start (the sign-up grant and the admin grant above).
create function pg_temp.bal() returns integer language sql as
  $$ select public.credit_balance('d1000000-0000-0000-0000-000000000001') - (select v from b0) $$;
create function pg_temp.spend() returns uuid language sql as
  $$ select (public.spend_credits('d1000000-0000-0000-0000-000000000001', 'premium_voice') ->> 'reservation_id')::uuid $$;

-- ── Price and rule ───────────────────────────────────────────────────────────────────────────
select is((select credits from public.credit_costs where action_key = 'premium_voice'), 16,
  'premium_voice holds 16 credits (2 + 2 × 7 blocks for the 20-minute session)');
select results_eq(
  $$ select public.live_voice_credits(s) from unnest(array[0, 1, 180, 181, 720, 721, 1200, 5000]) s $$,
  $$ values (4), (4), (4), (6), (10), (12), (16), (16) $$,
  '2 credits + 2 per started 3 minutes, at least one block, 20 minutes max');

-- ── Privileges ───────────────────────────────────────────────────────────────────────────────
select function_privs_are('public', 'settle_credits', array['uuid', 'integer'], 'authenticated', array[]::text[],
  'users can''t call settle_credits');
select function_privs_are('public', 'settle_credits', array['uuid', 'integer'], 'service_role', array['EXECUTE'],
  'the service role can call settle_credits');
select has_column('public', 'speaking_sessions', 'live_ended_at', 'speaking_sessions.live_ended_at exists');

-- ── A 12-minute session keeps 6 of the 9 held ────────────────────────────────────────────────
create temp table r as select pg_temp.spend() as id;
select is(pg_temp.bal(), -9, 'start holds 9');
select is(public.settle_credits((select id from r), 6) ->> 'refunded', '3', 'settle gives back 3');
select is(pg_temp.bal(), -6, 'the balance is down only the 6 kept');
select is(public.credits_spent_today('d1000000-0000-0000-0000-000000000001'), 6, 'the daily cap counts the 6 kept, not 0 or 9');
select is(public.settle_credits((select id from r), 3) ->> 'status', 'already_refunded', 'a second settle does nothing');
select is(pg_temp.bal(), -6, '…and gives nothing back');
select is(public.refund_credits((select id from r)) ->> 'status', 'already_refunded', 'nor can it be fully refunded afterwards');

-- ── Edge cases ───────────────────────────────────────────────────────────────────────────────
create temp table r2 as select pg_temp.spend() as id;
select is(public.settle_credits((select id from r2), 50) ->> 'kept', '9', 'keeping more than was held keeps the hold');
select is(pg_temp.bal(), -15, 'nothing comes back');

create temp table r3 as select pg_temp.spend() as id;
select is(public.refund_credits((select id from r3)) ->> 'refunded', '9', 'a session that broke off still gets all 9 back');
select is(public.credits_spent_today('d1000000-0000-0000-0000-000000000001'), 15, 'today: 6 + 9 kept, the refunded one counts 0');

select * from finish();
rollback;
