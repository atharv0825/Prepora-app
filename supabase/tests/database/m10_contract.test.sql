-- M10-C1 / M10-C2 contract: daily full tests, mock tests, no AI-generated content.
-- Run: supabase test db
begin;
select plan(17);

insert into auth.users (id, email) values
  ('10a00000-0000-0000-0000-000000000001', 'daily@prepora.test'),
  ('10a00000-0000-0000-0000-000000000002', 'other@prepora.test');

create function pg_temp.sign_in(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- ── plans.limits ────────────────────────────────────────────────────────────────────────────
select ok(public.plan_limits_valid((select limits from public.plans where id = 'gold')), 'the Gold limits are valid');
select ok(not public.plan_limits_valid((select limits from public.plans where id = 'gold') || '{"ai_gen": true}'),
  'ai_gen is no longer a plan flag');
select ok(not public.plan_limits_valid((select limits from public.plans where id = 'gold') - 'daily_full_tests'),
  'daily_full_tests is required');

-- ── No AI-generated content ─────────────────────────────────────────────────────────────────
select throws_ok(
  $$ insert into public.reading_tests (test_type, title, source) values ('academic', 'AI test', 'ai') $$,
  '23514', null, 'a Reading test can''t be AI-generated');
select throws_ok(
  $$ insert into public.speaking_topics (part, title, cue_card_points, source) values (2, 'AI card', array['a'], 'ai') $$,
  '23514', null, 'a Speaking topic can''t be AI-generated');
select throws_ok(
  $$ update public.credit_costs set required_feature = 'ai_gen' where action_key = 'ocr' $$,
  '23514', null, 'no action can require ai_gen');
select is((select count(*) from public.credit_costs where action_key like 'gen\_%'), 0::bigint, 'the gen_* actions are gone');

-- ── daily_test_usage ────────────────────────────────────────────────────────────────────────
insert into public.daily_test_usage (user_id, day, module, used) values
  ('10a00000-0000-0000-0000-000000000001', current_date, 'reading', 2),
  ('10a00000-0000-0000-0000-000000000002', current_date, 'reading', 1);
select throws_ok(
  $$ insert into public.daily_test_usage (user_id, day, module, used) values ('10a00000-0000-0000-0000-000000000001', current_date, 'reading', 1) $$,
  '23505', null, 'one row per student, day and section');

set local role authenticated;
select pg_temp.sign_in('10a00000-0000-0000-0000-000000000001');
select results_eq($$ select module::text, used from public.daily_test_usage $$, $$ values ('reading', 2) $$,
  'a student reads only their own daily counts');
select throws_ok(
  $$ update public.daily_test_usage set used = 0 $$,
  '42501', null, 'students can''t change their counts');
reset role;

-- ── mock_tests ──────────────────────────────────────────────────────────────────────────────
insert into public.mock_tests (id, user_id, test_type, listening_band) values
  ('10b00000-0000-0000-0000-000000000001', '10a00000-0000-0000-0000-000000000001', 'academic', 7);
select throws_ok(
  $$ insert into public.mock_tests (user_id, test_type) values ('10a00000-0000-0000-0000-000000000001', 'general') $$,
  '23505', null, 'one mock test in progress per student');
select throws_ok(
  $$ insert into public.mock_tests (user_id, test_type, reading_band) values ('10a00000-0000-0000-0000-000000000002', 'academic', 6) $$,
  '23514', null, 'modules go in order: no Reading band without Listening');
select throws_ok(
  $$ update public.mock_tests set status = 'completed', finished_at = now() where id = '10b00000-0000-0000-0000-000000000001' $$,
  '23514', null, 'completed needs all four bands and the overall band');
select lives_ok(
  $$ update public.mock_tests set reading_band = 6.5, writing_band = 6, speaking_band = 6.5, overall_band = 6.5,
       status = 'completed', finished_at = now() where id = '10b00000-0000-0000-0000-000000000001' $$,
  'a finished mock test is saved');
select lives_ok(
  $$ insert into public.mock_tests (user_id, test_type) values ('10a00000-0000-0000-0000-000000000001', 'general') $$,
  'a new mock test can start once the last one is finished');

set local role authenticated;
select pg_temp.sign_in('10a00000-0000-0000-0000-000000000002');
select is((select count(*) from public.mock_tests), 0::bigint, 'students don''t see others'' mock tests');
select throws_ok(
  $$ insert into public.mock_tests (user_id, test_type) values ('10a00000-0000-0000-0000-000000000002', 'academic') $$,
  '42501', null, 'students can''t write mock tests directly');
reset role;

select * from finish();
rollback;
