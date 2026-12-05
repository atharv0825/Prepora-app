-- M10-B1 daily full tests, M10-B4 mock tests. Run: supabase test db
begin;
select plan(23);

insert into auth.users (id, email) values
  ('10c00000-0000-0000-0000-000000000001', 'gold@prepora.test'),
  ('10c00000-0000-0000-0000-000000000002', 'free@prepora.test'),
  ('10c00000-0000-0000-0000-000000000003', 'plat@prepora.test');
update public.profiles set plan = 'gold', timezone = 'Asia/Kolkata' where id = '10c00000-0000-0000-0000-000000000001';
update public.profiles set plan = 'platinum' where id = '10c00000-0000-0000-0000-000000000003';

create function pg_temp.sign_in(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.read(p_user uuid, p_test uuid) returns jsonb language sql as $$
  select public.record_test_attempt(p_user, 'reading', p_test, '{}'::jsonb, 30, 7);
$$;

-- Content: writing tasks and speaking topics.
insert into public.writing_tasks (id, task_no, test_type, title, prompt) values
  ('10d00000-0000-0000-0000-000000000001', 1, 'academic', 'Chart A', 'Describe…'),
  ('10d00000-0000-0000-0000-000000000002', 2, null, 'Essay A', 'Discuss…'),
  ('10d00000-0000-0000-0000-000000000003', 2, null, 'Essay B', 'Discuss…'),
  ('10d00000-0000-0000-0000-000000000004', 2, null, 'Essay C', 'Discuss…');
insert into public.speaking_topics (id, part, title, cue_card_points) values
  ('10e00000-0000-0000-0000-000000000001', 2, 'Card A', array['a', 'b']),
  ('10e00000-0000-0000-0000-000000000002', 2, 'Card B', array['a', 'b']),
  ('10e00000-0000-0000-0000-000000000003', 2, 'Card C', array['a', 'b']);
create function pg_temp.essay(p_user uuid, p_task uuid) returns void language sql as $$
  insert into public.writing_submissions (user_id, task_id, input_mode, text, word_count, scores, band)
  values (p_user, p_task, 'typed', 'An essay.', 2, '{"ta": 6, "cc": 6, "lr": 7, "gra": 7}', 6.5);
$$;
insert into public.speaking_sessions (id, user_id, mode) values
  ('10f00000-0000-0000-0000-000000000001', '10c00000-0000-0000-0000-000000000001', 'part2'),
  ('10f00000-0000-0000-0000-000000000002', '10c00000-0000-0000-0000-000000000001', 'part2'),
  ('10f00000-0000-0000-0000-000000000003', '10c00000-0000-0000-0000-000000000001', 'part2');
create function pg_temp.speak(p_session uuid, p_topic uuid) returns void language sql as $$
  insert into public.speaking_responses (session_id, user_id, topic_id, part, transcript, scores, band)
  values (p_session, '10c00000-0000-0000-0000-000000000001', p_topic, 2, 'Words.', '{"fc": 6, "lr": 6, "gra": 6, "pron": 6}', 6);
$$;

-- ── Reading / Listening: no daily limit (2026-12: daily limits are for Speaking only) ───────
select is((select count(*) from generate_series(1, 5) g
           where (pg_temp.read('10c00000-0000-0000-0000-000000000001', ('10a10000-0000-0000-0000-00000000000' || g)::uuid) ->> 'ok')::boolean),
  5::bigint, 'Gold: five new Reading tests in a day, no daily limit');
select is((pg_temp.read('10c00000-0000-0000-0000-000000000001', '10a10000-0000-0000-0000-000000000006') -> 'daily_tests' ->> 'limit'), '0',
  'Reading has no daily limit');
select is((select count(*) from public.test_attempts where user_id = '10c00000-0000-0000-0000-000000000001'), 6::bigint,
  'every test is saved');
select is((public.record_test_attempt('10c00000-0000-0000-0000-000000000001', 'listening', '10a10000-0000-0000-0000-000000000009',
  '{}'::jsonb, 30, 7) ->> 'ok'), 'true', 'Listening too');
select is((select count(*) from public.usage_allowance where user_id = '10c00000-0000-0000-0000-000000000001'), 0::bigint,
  'paid plans don''t touch the monthly allowance');

-- Free: monthly allowance, no daily count.
select is((pg_temp.read('10c00000-0000-0000-0000-000000000002', '10a10000-0000-0000-0000-000000000001') -> 'allowance' ->> 'used'), '1',
  'Free uses the monthly allowance');
select is((pg_temp.read('10c00000-0000-0000-0000-000000000002', '10a10000-0000-0000-0000-000000000002') -> 'daily_tests'), 'null'::jsonb,
  'Free has no daily count');
select is((pg_temp.read('10c00000-0000-0000-0000-000000000002', '10a10000-0000-0000-0000-000000000003') ->> 'code'), 'allowance_exceeded',
  'Free''s third test this month: allowance_exceeded');

-- Platinum: no limit either.
select is((select count(*) from generate_series(1, 5) g
           where (pg_temp.read('10c00000-0000-0000-0000-000000000003', ('10a20000-0000-0000-0000-00000000000' || g)::uuid) ->> 'ok')::boolean),
  5::bigint, 'Platinum: five new Reading tests in a day');

-- ── Writing: no daily limit ─────────────────────────────────────────────────────────────────
select pg_temp.essay('10c00000-0000-0000-0000-000000000001', '10d00000-0000-0000-0000-000000000002');
select pg_temp.essay('10c00000-0000-0000-0000-000000000001', '10d00000-0000-0000-0000-000000000003');
select lives_ok($$ select pg_temp.essay('10c00000-0000-0000-0000-000000000001', '10d00000-0000-0000-0000-000000000004') $$,
  'a third new Task 2 today is fine');
select lives_ok($$ select pg_temp.essay('10c00000-0000-0000-0000-000000000001', '10d00000-0000-0000-0000-000000000001') $$,
  'Task 1 too');
select is(public.use_daily_test('10c00000-0000-0000-0000-000000000001', 'writing', 2::smallint, gen_random_uuid(), true) ->> 'ok',
  'true', 'the dry check finds no Writing limit');

-- ── Speaking: per part ──────────────────────────────────────────────────────────────────────
select pg_temp.speak('10f00000-0000-0000-0000-000000000001', '10e00000-0000-0000-0000-000000000001');
select pg_temp.speak('10f00000-0000-0000-0000-000000000002', '10e00000-0000-0000-0000-000000000002');
select throws_ok($$ select pg_temp.speak('10f00000-0000-0000-0000-000000000003', '10e00000-0000-0000-0000-000000000003') $$,
  'PT429', 'daily_tests_reached', 'a third new Part 2 card today is refused');
select throws_ok($$ select public.use_daily_test('10c00000-0000-0000-0000-000000000001', 'speaking', 0::smallint, null) $$,
  '22023', null, 'Speaking needs a part 1–3');

-- ── get_my_daily_tests ──────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.sign_in('10c00000-0000-0000-0000-000000000001');
select is((select jsonb_agg(m -> 'used' order by o) from jsonb_array_elements(public.get_my_daily_tests() -> 'modules') with ordinality as x(m, o)),
  '[0, 0, 0, 2]'::jsonb, 'today per section: only Speaking is counted (2 Part 2 cards)');
select is((select jsonb_agg((m ->> 'limit')::int order by o) from jsonb_array_elements(public.get_my_daily_tests() -> 'modules') with ordinality as x(m, o)),
  '[0, 0, 0, 2]'::jsonb, 'the daily limit is for Speaking only (Gold 2)');
select is(public.get_my_daily_tests() ->> 'timezone', 'Asia/Kolkata', 'in the student''s time zone');
select throws_ok($$ select public.use_daily_test('10c00000-0000-0000-0000-000000000001', 'reading', 0::smallint, null) $$,
  '42501', null, 'students can''t count tests themselves');

-- ── Mock tests (Platinum: 4 a month) ────────────────────────────────────────────────────────
select pg_temp.sign_in('10c00000-0000-0000-0000-000000000003');
select is(public.start_mock_test('academic') ->> 'ok', 'true', 'Platinum starts a mock test');
select throws_ok(
  $$ select public.record_mock_module((select id from public.mock_tests where user_id = '10c00000-0000-0000-0000-000000000003'), 'reading', '{}') $$,
  'PT409', null, 'modules go in order: Listening first');
reset role;
insert into public.test_attempts (id, user_id, module, test_id, raw_score, band, created_at) values
  ('10b10000-0000-0000-0000-000000000001', '10c00000-0000-0000-0000-000000000003', 'listening', gen_random_uuid(), 30, 7, now() + interval '1 second');
set local role authenticated;
select pg_temp.sign_in('10c00000-0000-0000-0000-000000000003');
select is(public.record_mock_module((select id from public.mock_tests where user_id = '10c00000-0000-0000-0000-000000000003'), 'listening',
  '{"attempt_id": "10b10000-0000-0000-0000-000000000001"}') ->> 'listening_band', '7.0', 'the Listening band is taken from the attempt');
select public.abandon_mock_test((select id from public.mock_tests where user_id = '10c00000-0000-0000-0000-000000000003'));
select is((select status::text from public.mock_tests where user_id = '10c00000-0000-0000-0000-000000000003'), 'abandoned',
  'a student can give up their mock test');
reset role;

select is(array[public.ielts_round(6.125), public.ielts_round(6.25), public.ielts_round(6.625), public.ielts_round(6.75)],
  array[6, 6.5, 6.5, 7]::numeric[], 'IELTS rounding: quarters go up');

select * from finish();
rollback;
