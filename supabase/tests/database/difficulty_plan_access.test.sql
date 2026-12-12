-- Difficulty decides the plan too (20270125090000). Run: supabase test db
begin;
select plan(9);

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

-- Writing and Speaking: from difficulty.
insert into public.speaking_topics (part, title, questions, difficulty) values (1, 'Hometown', array['Where is your hometown?'], 'medium');
select is((select min_plan from public.speaking_topics where title = 'Hometown' order by created_at desc limit 1), 'gold'::public.plan_tier,
  'a Medium Speaking topic is Gold');
update public.speaking_topics set difficulty = 'normal' where title = 'Hometown';
select is((select min_plan from public.speaking_topics where title = 'Hometown' order by created_at desc limit 1), 'free'::public.plan_tier,
  'made Normal: Free');

select * from finish();
rollback;
