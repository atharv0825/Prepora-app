-- M10-F3 support: advance_my_mock_test picks up finished sections in order; Speaking by parts.
-- Run: supabase test db
begin;
select plan(11);

insert into auth.users (id, email) values ('10f10000-0000-0000-0000-000000000001', 'mock@prepora.test');
update public.profiles set plan = 'platinum' where id = '10f10000-0000-0000-0000-000000000001';

create function pg_temp.sign_in(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.advance() returns jsonb language sql as $$ select public.advance_my_mock_test() $$;

insert into public.reading_tests (id, test_type, title) values
  ('10f20000-0000-0000-0000-000000000001', 'academic', 'Mock reading'),
  ('10f20000-0000-0000-0000-000000000002', 'general', 'GT reading');
insert into public.writing_tasks (id, task_no, test_type, title, prompt) values
  ('10f30000-0000-0000-0000-000000000001', 1, 'academic', 'Chart', 'Describe…'),
  ('10f30000-0000-0000-0000-000000000002', 2, null, 'Essay', 'Discuss…');

set local role authenticated;
select pg_temp.sign_in('10f10000-0000-0000-0000-000000000001');
select is(pg_temp.advance(), null, 'no mock test: nothing to advance');
select is(public.start_mock_test('academic') ->> 'ok', 'true', 'mock test started');
reset role;

-- A Listening test before the mock started doesn't count; one after does.
insert into public.test_attempts (user_id, module, test_id, raw_score, band, created_at) values
  ('10f10000-0000-0000-0000-000000000001', 'listening', gen_random_uuid(), 20, 5.5, now() - interval '1 day'),
  ('10f10000-0000-0000-0000-000000000001', 'listening', gen_random_uuid(), 32, 7.5, now() + interval '1 minute'),
  -- A General Training Reading test doesn't fit an Academic mock test.
  ('10f10000-0000-0000-0000-000000000001', 'reading', '10f20000-0000-0000-0000-000000000002', 35, 7.5, now() + interval '2 minutes');

set local role authenticated;
select pg_temp.sign_in('10f10000-0000-0000-0000-000000000001');
select is(pg_temp.advance() ->> 'listening_band', '7.5', 'Listening taken from the attempt after the start');
select is(pg_temp.advance() ->> 'reading_band', null, 'a General Training Reading test is not used for an Academic mock');
reset role;

insert into public.test_attempts (user_id, module, test_id, raw_score, band, created_at) values
  ('10f10000-0000-0000-0000-000000000001', 'reading', '10f20000-0000-0000-0000-000000000001', 30, 7, now() + interval '3 minutes');
insert into public.writing_submissions (user_id, task_id, input_mode, text, word_count, scores, band, created_at) values
  ('10f10000-0000-0000-0000-000000000001', '10f30000-0000-0000-0000-000000000001', 'typed', 'A chart.', 2, '{"ta": 6, "cc": 6, "lr": 6, "gra": 6}', 6, now() + interval '4 minutes');

set local role authenticated;
select pg_temp.sign_in('10f10000-0000-0000-0000-000000000001');
select is(pg_temp.advance() ->> 'reading_band', '7.0', 'Reading recorded');
select is(pg_temp.advance() ->> 'writing_band', null, 'Writing waits for both tasks');
reset role;

insert into public.writing_submissions (user_id, task_id, input_mode, text, word_count, scores, band, created_at) values
  ('10f10000-0000-0000-0000-000000000001', '10f30000-0000-0000-0000-000000000002', 'typed', 'An essay.', 2, '{"ta": 7, "cc": 7, "lr": 7, "gra": 7}', 7, now() + interval '5 minutes');
-- Speaking by parts: Parts 1 and 2 done, Part 3 not yet.
insert into public.speaking_sessions (user_id, mode, status, started_at, completed_at, overall_band) values
  ('10f10000-0000-0000-0000-000000000001', 'part1', 'completed', now() + interval '6 minutes', now() + interval '7 minutes', 6),
  ('10f10000-0000-0000-0000-000000000001', 'part2', 'completed', now() + interval '8 minutes', now() + interval '9 minutes', 6.5);

set local role authenticated;
select pg_temp.sign_in('10f10000-0000-0000-0000-000000000001');
select is(pg_temp.advance() ->> 'writing_band', '6.5', 'Writing: Task 2 counts twice ((6 + 2×7) / 3 = 6.67 → 6.5)');
select is(pg_temp.advance() ->> 'status', 'in_progress', 'Speaking waits for all three parts');
reset role;

insert into public.speaking_sessions (user_id, mode, status, started_at, completed_at, overall_band) values
  ('10f10000-0000-0000-0000-000000000001', 'part3', 'completed', now() + interval '10 minutes', now() + interval '11 minutes', 7);

set local role authenticated;
select pg_temp.sign_in('10f10000-0000-0000-0000-000000000001');
select is(pg_temp.advance() ->> 'speaking_band', '6.5', 'Speaking from the three parts (6, 6.5, 7 → 6.5)');
select is((select overall_band from public.mock_tests where user_id = '10f10000-0000-0000-0000-000000000001'), 7.0,
  'overall: (7.5 + 7 + 6.5 + 6.5) / 4 = 6.875 → 7');
select is((select status::text from public.mock_tests where user_id = '10f10000-0000-0000-0000-000000000001'), 'completed', 'the mock test is complete');
reset role;

select * from finish();
rollback;
