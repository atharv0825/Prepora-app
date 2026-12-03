-- M11-B5: weekly AI cost report (20261225090000_ai_cost_report.sql).
begin;
select plan(8);

select is(public.ai_cost_budget_per_credit(), 0.01::numeric, 'the budget is $0.01 per credit');

insert into auth.users (id, email) values
  ('ac000000-0000-0000-0000-000000000001', 'cost-admin@prepora.test'),
  ('ac000000-0000-0000-0000-000000000002', 'cost-student@prepora.test');
insert into public.profiles (id, role) values
  ('ac000000-0000-0000-0000-000000000001', 'admin'),
  ('ac000000-0000-0000-0000-000000000002', 'user')
on conflict (id) do update set role = excluded.role;

-- A clean slate inside this test (rolled back at the end), and a test-only action.
delete from public.ai_usage;
insert into public.credit_costs (action_key, label, credits) values ('cr_test_writing', 'Cost report test action', 5);

-- This week: two Writing calls (one failed and refunded), one voice session (estimated cost).
-- Last week: one Writing call. Ten weeks ago: one call outside an 8-week report.
insert into public.ai_usage (user_id, action_key, model, cost_usd, credits_charged, success, created_at) values
  ('ac000000-0000-0000-0000-000000000002', 'cr_test_writing', 'deepseek', 0.04, 5, true, now()),
  ('ac000000-0000-0000-0000-000000000002', 'cr_test_writing', 'deepseek', 0.002, 0, false, now()),
  ('ac000000-0000-0000-0000-000000000002', 'premium_voice', 'gemini-live', 0.132, 6, true, now()),
  ('ac000000-0000-0000-0000-000000000002', 'cr_test_writing', 'deepseek', 0.03, 5, true, now() - interval '7 days'),
  ('ac000000-0000-0000-0000-000000000002', 'cr_test_writing', 'deepseek', 1, 1, true, now() - interval '70 days');

select set_config('request.jwt.claims', json_build_object('sub', 'ac000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select * from public.admin_ai_cost_report(8) $$, '42501', null, 'students can''t read the report');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', 'ac000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table rep on commit drop as select * from public.admin_ai_cost_report(8);
reset role;

select results_eq(
  $$ select calls, failed, credits, cost_usd from rep where action_key = 'cr_test_writing' and week_start = date_trunc('week', now() at time zone 'UTC')::date $$,
  $$ values (2, 1, 5, 0.042000::numeric) $$,
  'this week''s Writing: 2 calls, 1 failed, the refunded one keeps 0 credits, both cost');
select is((select cost_per_credit from rep where action_key = 'cr_test_writing' and week_start = date_trunc('week', now() at time zone 'UTC')::date), 0.00840::numeric,
  'cost per credit = cost / credits kept ($0.042 / 5)');
select is((select estimated from rep where action_key = 'premium_voice'), true, 'the voice examiner''s cost is flagged as an estimate');
select is((select cost_per_credit from rep where action_key = 'premium_voice'), 0.02200::numeric, 'voice: $0.132 / 6 credits = $0.022, over the budget');
select is((select count(*)::int from rep where action_key = 'cr_test_writing'), 2, 'this week and last week; 10 weeks ago is outside an 8-week report');
select is((select count(*)::int from public.admin_ai_cost_report(1) r where false), 0, 'one week works too');

select * from finish();
rollback;
