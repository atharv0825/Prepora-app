-- Difficulty decides the plan too (20270125090000); Free gets 2 Normal per list (20270126090000). Run: supabase test db
begin;
select plan(16);

select is(public.plan_for_difficulty('normal'), 'free'::public.plan_tier, 'Normal: Free');
select is(public.plan_for_difficulty('medium'), 'gold'::public.plan_tier, 'Medium: Gold');
select is(public.plan_for_difficulty('hard'), 'platinum'::public.plan_tier, 'Hard: Platinum');

-- Reading: the higher of number and difficulty; an override still wins.
insert into public.reading_tests (test_type, difficulty) values ('academic', 'hard');
select is((select min_plan from public.reading_tests where test_type = 'academic' order by test_no desc limit 1), 'platinum'::public.plan_tier,
  'a Hard test is Platinum whatever its number');
insert into public.reading_tests (test_type, difficulty) values ('academic', 'normal');
select is((select min_plan = public.plan_for_test_no('reading', test_no) from public.reading_tests where test_type = 'academic' order by test_no desc limit 1), true,
  'a Normal test follows its number');
update public.reading_tests set difficulty = 'medium' where test_no = (select max(test_no) from public.reading_tests where test_type = 'academic') and test_type = 'academic';
select is((select min_plan from public.reading_tests where test_type = 'academic' order by test_no desc limit 1),
  greatest(public.plan_for_test_no('reading', (select max(test_no) from public.reading_tests where test_type = 'academic')), 'gold'::public.plan_tier),
  'changing the difficulty re-works the plan');
insert into public.reading_tests (test_type, difficulty, plan_override) values ('academic', 'hard', 'free');
select is((select min_plan from public.reading_tests where test_type = 'academic' order by test_no desc limit 1), 'free'::public.plan_tier,
  'a plan set by hand still wins (a bonus Hard test for everyone)');

-- Writing and Speaking (20270126090000): Hard Platinum, Medium Gold, and Normal Free only for the
-- first 2 published items of a list (oldest first); the other Normal ones Gold. Dated 2000 so
-- they're older than anything else in the database.
insert into public.speaking_topics (part, title, questions, difficulty, status, created_at) values
  (1, 'FT medium', array['Q?'], 'medium', 'published', '2000-01-01 00:00:00'),
  (1, 'FT draft', array['Q?'], 'normal', 'draft', '2000-01-01 00:00:00'),
  (1, 'FT one', array['Q?'], 'normal', 'published', '2000-01-01 00:00:01'),
  (1, 'FT two', array['Q?'], 'normal', 'published', '2000-01-01 00:00:02'),
  (1, 'FT three', array['Q?'], 'normal', 'published', '2000-01-01 00:00:03');
create or replace function pg_temp.plan_of(p_title text) returns public.plan_tier language sql as $$
  select min_plan from public.speaking_topics where title = p_title
  union all select min_plan from public.writing_tasks where title = p_title
  limit 1;
$$;
select is(pg_temp.plan_of('FT medium'), 'gold'::public.plan_tier, 'a Medium Speaking topic is Gold');
select is(array[pg_temp.plan_of('FT one'), pg_temp.plan_of('FT two'), pg_temp.plan_of('FT three')],
  array['free', 'free', 'gold']::public.plan_tier[], 'Free gets the first 2 published Normal Part 1 sets, the third is Gold');
select is(pg_temp.plan_of('FT draft'), 'gold'::public.plan_tier, 'a draft takes no free place');

update public.speaking_topics set difficulty = 'hard' where title = 'FT one';
select is(array[pg_temp.plan_of('FT one'), pg_temp.plan_of('FT three')],
  array['platinum', 'free']::public.plan_tier[], 'made Hard: Platinum, and the next Normal set takes its free place');

update public.speaking_topics set plan_override = 'free' where title = 'FT medium';
select is(pg_temp.plan_of('FT medium'), 'free'::public.plan_tier, 'a plan set by hand wins');

-- Part 2 cards are their own list; a Part 3 discussion follows its card.
insert into public.speaking_topics (part, title, cue_card_points, status, created_at) values
  (2, 'FT card one', array['a', 'b'], 'published', '2000-01-01 00:00:01'),
  (2, 'FT card two', array['a', 'b'], 'published', '2000-01-01 00:00:02'),
  (2, 'FT card three', array['a', 'b'], 'published', '2000-01-01 00:00:03');
insert into public.speaking_topics (part, title, questions, parent_topic_id, status)
select 3, 'FT p3 of ' || title, array['Why?'], id, 'published' from public.speaking_topics where title in ('FT card one', 'FT card three');
select is(array[pg_temp.plan_of('FT card one'), pg_temp.plan_of('FT card two'), pg_temp.plan_of('FT card three')],
  array['free', 'free', 'gold']::public.plan_tier[], 'Part 2: the first 2 published Normal cards are Free');
select is(array[pg_temp.plan_of('FT p3 of FT card one'), pg_temp.plan_of('FT p3 of FT card three')],
  array['free', 'gold']::public.plan_tier[], 'a Part 3 discussion opens with its card');

-- Writing: one list per task (Task 1 Academic, Task 1 General, Task 2); mock-only tasks Gold.
insert into public.writing_tasks (task_no, title, prompt, status, created_at) values
  (2, 'FT essay one', 'Discuss.', 'published', '2000-01-01 00:00:01'),
  (2, 'FT essay two', 'Discuss.', 'published', '2000-01-01 00:00:02'),
  (2, 'FT essay three', 'Discuss.', 'published', '2000-01-01 00:00:03');
insert into public.writing_tasks (task_no, test_type, title, prompt, status, created_at) values
  (1, 'general', 'FT letter one', 'Write a letter.', 'published', '2000-01-01 00:00:04');
select is(array[pg_temp.plan_of('FT essay one'), pg_temp.plan_of('FT essay two'), pg_temp.plan_of('FT essay three'), pg_temp.plan_of('FT letter one')],
  array['free', 'free', 'gold', 'free']::public.plan_tier[], 'Writing: 2 free per task list, Task 1 General counted apart');
update public.writing_tasks set status = 'archived' where title = 'FT essay two';
select is(pg_temp.plan_of('FT essay three'), 'free'::public.plan_tier, 'archiving a free essay frees a place for the next');

select * from finish();
rollback;
