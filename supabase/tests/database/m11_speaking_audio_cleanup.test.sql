-- M11-B3: deleting raw Speaking recordings after 30 days (20261224090000_speaking_audio_cleanup.sql).
begin;
select plan(12);

select is(public.speaking_audio_retention(), interval '30 days', 'recordings are kept 30 days');

-- Privileges: server only.
select function_privs_are('public', 'speaking_audio_expired', array['integer'], 'authenticated', array[]::text[], 'students can''t list expired recordings');
select function_privs_are('public', 'speaking_audio_clear_expired', array[]::text[], 'authenticated', array[]::text[], 'students can''t clear paths');
select function_privs_are('public', 'run_speaking_audio_cleanup', array[]::text[], 'authenticated', array[]::text[], 'students can''t start the clean-up');
select function_privs_are('public', 'speaking_audio_expired', array['integer'], 'service_role', array['EXECUTE'], 'the service role can');
select isnt((select count(*) from cron.job where jobname = 'prepora-speaking-audio-cleanup' and schedule = '17 3 * * *'), 0::bigint, 'the daily job is scheduled');

-- Files: one 31 days old, one 29 days old, one old file in another bucket.
insert into storage.objects (bucket_id, name, created_at) values
  ('speaking-audio', 'c1000000-0000-0000-0000-000000000001/old.webm', now() - interval '31 days'),
  ('speaking-audio', 'c1000000-0000-0000-0000-000000000001/new.webm', now() - interval '29 days'),
  ('writing-photos', 'c1000000-0000-0000-0000-000000000001/page.jpg', now() - interval '90 days');
select ok('c1000000-0000-0000-0000-000000000001/old.webm' in (select public.speaking_audio_expired(1000)), 'a 31-day-old recording is expired');
select ok('c1000000-0000-0000-0000-000000000001/new.webm' not in (select public.speaking_audio_expired(1000)), 'a 29-day-old one is kept');
select ok('c1000000-0000-0000-0000-000000000001/page.jpg' not in (select public.speaking_audio_expired(1000)), 'other buckets are untouched');
select is((select count(*)::int from public.speaking_audio_expired(0)), least(1, (select count(*)::int from public.speaking_audio_expired(1000))), 'the limit is at least 1');

-- Answers: an old one loses its paths, a recent one keeps them, transcripts stay.
insert into auth.users (id, email) values ('c1000000-0000-0000-0000-000000000001', 'audio-cleanup@prepora.test');
insert into public.speaking_topics (id, part, title, questions, status, published_at)
values ('c2000000-0000-0000-0000-000000000001', 1, 'Cleanup topic', array['Q1?', 'Q2?', 'Q3?'], 'published', now());
insert into public.speaking_sessions (id, user_id, mode) values
  ('c3000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'part1'),
  ('c3000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'part1');
insert into public.speaking_responses (user_id, session_id, topic_id, part, audio_paths, transcript, scores, band, created_at) values
  ('c1000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 1,
   array['c1000000-0000-0000-0000-000000000001/old.webm'], 'An old answer.', '{"fc":6,"lr":6,"gra":6,"pron":6}', 6, now() - interval '31 days'),
  ('c1000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000001', 1,
   array['c1000000-0000-0000-0000-000000000001/new.webm'], 'A recent answer.', '{"fc":6,"lr":6,"gra":6,"pron":6}', 6, now() - interval '1 day');
select cmp_ok(public.speaking_audio_clear_expired(), '>=', 1, 'old answers lose their audio paths');
select results_eq(
  $$ select cardinality(audio_paths), transcript from public.speaking_responses where user_id = 'c1000000-0000-0000-0000-000000000001' order by created_at $$,
  $$ values (0, 'An old answer.'), (1, 'A recent answer.') $$,
  'the recent answer keeps its recording; transcripts stay');

select * from finish();
rollback;
