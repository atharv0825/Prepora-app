-- Difficulty and topic on practice items (20270124090000). Run: supabase test db
begin;
select plan(13);

select enum_has_labels('public', 'content_difficulty', array['normal', 'medium', 'hard'], 'difficulty: Normal, Medium, Hard');

select col_not_null('public', 'reading_tests', 'difficulty', 'reading: difficulty required');
select col_default_is('public', 'reading_tests', 'difficulty', 'medium', 'reading: Medium by default');
select col_is_null('public', 'reading_tests', 'topic', 'reading: topic optional');
select col_default_is('public', 'listening_tests', 'difficulty', 'medium', 'listening: Medium by default');
select col_is_null('public', 'listening_tests', 'topic', 'listening: topic optional');
select col_default_is('public', 'writing_tasks', 'difficulty', 'medium', 'writing: Medium by default');
select col_is_null('public', 'writing_tasks', 'topic', 'writing: topic optional');
select col_default_is('public', 'speaking_topics', 'difficulty', 'medium', 'speaking: Medium by default');
select col_is_null('public', 'speaking_topics', 'topic', 'speaking: topic optional');

-- Students read them (table-level select covers the new columns).
select ok(has_column_privilege('authenticated', 'public.reading_tests', 'difficulty', 'select'), 'students can read difficulty');
select ok(has_column_privilege('anon', 'public.speaking_topics', 'topic', 'select'), 'signed-out pages can read topic');

-- A blank or too-long topic is refused (a check on each table).
select col_has_check('public', 'writing_tasks', 'topic', 'writing: topic has a length check');

select * from finish();
rollback;
