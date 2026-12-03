-- M11-B2: per-user request limits (20261226090000_rate_limits.sql).
begin;
select plan(11);

insert into auth.users (id, email) values
  ('ab000000-0000-0000-0000-000000000001', 'limits-a@prepora.test'),
  ('ab000000-0000-0000-0000-000000000002', 'limits-b@prepora.test');

select function_privs_are('public', 'rate_limit_hit', array['uuid', 'text', 'integer', 'integer'], 'authenticated', array[]::text[], 'students can''t call the counter');
select function_privs_are('public', 'rate_limit_hit', array['uuid', 'text', 'integer', 'integer'], 'service_role', array['EXECUTE'], 'the service role can');
select table_privs_are('public', 'rate_limit_counters', 'authenticated', array[]::text[], 'students can''t read or write the counters');

-- Per minute: 3 allowed, the 4th refused.
select is(public.rate_limit_hit('ab000000-0000-0000-0000-000000000001', 'score-writing', 3, 100) ->> 'allowed', 'true', '1st allowed');
select public.rate_limit_hit('ab000000-0000-0000-0000-000000000001', 'score-writing', 3, 100);
select public.rate_limit_hit('ab000000-0000-0000-0000-000000000001', 'score-writing', 3, 100);
create temp table r4 as select public.rate_limit_hit('ab000000-0000-0000-0000-000000000001', 'score-writing', 3, 100) as r;
select is((select r ->> 'allowed' from r4), 'false', 'the 4th in a minute is refused');
select is((select r ->> 'limit' from r4), 'minute', '…by the per-minute limit');
select ok((select (r ->> 'retry_after')::int between 1 and 60 from r4), '…with a wait of at most a minute');

-- Other functions and other students have their own counts.
select is(public.rate_limit_hit('ab000000-0000-0000-0000-000000000001', 'ocr-writing', 3, 100) ->> 'allowed', 'true', 'another function still works');
select is(public.rate_limit_hit('ab000000-0000-0000-0000-000000000002', 'score-writing', 3, 100) ->> 'allowed', 'true', 'another student still works');

-- Per hour.
select public.rate_limit_hit('ab000000-0000-0000-0000-000000000002', 'examiner-turn', 100, 2);
select public.rate_limit_hit('ab000000-0000-0000-0000-000000000002', 'examiner-turn', 100, 2);
select is(public.rate_limit_hit('ab000000-0000-0000-0000-000000000002', 'examiner-turn', 100, 2) ->> 'limit', 'hour', 'the hourly limit applies too');

-- Clean-up removes windows older than 2 hours.
insert into public.rate_limit_counters (user_id, key, window_seconds, window_start, hits)
values ('ab000000-0000-0000-0000-000000000001', 'old', 60, now() - interval '3 hours', 5);
select cmp_ok(public.rate_limit_cleanup(), '>=', 1, 'old windows are removed');

select * from finish();
rollback;
