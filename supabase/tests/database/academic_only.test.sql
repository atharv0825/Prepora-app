-- Academic only (20270127090000): every profile is Academic, onboarding's weakest skill, and the
-- beta review's "onboarded" counting the target band. Run: supabase test db
begin;
select plan(8);

insert into auth.users (id, email) values
  ('ac000000-0000-0000-0000-000000000001', 'ac1@example.com'),
  ('ac000000-0000-0000-0000-000000000002', 'ac2@example.com'),
  ('ac000000-0000-0000-0000-000000000003', 'ac-admin@example.com');
insert into public.profiles (id) values
  ('ac000000-0000-0000-0000-000000000001'),
  ('ac000000-0000-0000-0000-000000000002'),
  ('ac000000-0000-0000-0000-000000000003')
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'ac000000-0000-0000-0000-000000000003';

-- Structure
select is((select test_type::text from public.profiles where id = 'ac000000-0000-0000-0000-000000000001'), 'academic', 'a new student starts Academic');
select enum_has_labels('public', 'ielts_skill', array['listening', 'reading', 'writing', 'speaking'], 'ielts_skill values');
select ok(has_column_privilege('authenticated', 'public.profiles', 'weakest_skill', 'UPDATE'), 'students can set their weakest skill');

-- The student answers onboarding
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(
  $$ update public.profiles set target_band = 7, weakest_skill = 'writing' where id = 'ac000000-0000-0000-0000-000000000001' $$,
  'a student saves their band and weakest skill');
select throws_ok(
  $$ update public.profiles set weakest_skill = 'grammar' where id = 'ac000000-0000-0000-0000-000000000001' $$,
  '22P02', null, 'only the four skills');
select is((select weakest_skill::text from public.profiles where id = 'ac000000-0000-0000-0000-000000000001'), 'writing', 'saved');

-- Beta review: onboarded = has a target band (everyone has a test type now)
select set_config('request.jwt.claims', '{"sub":"ac000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select ok(
  ((public.admin_beta_review(1) -> 'funnel' ->> 'onboarded')::int) < ((public.admin_beta_review(1) -> 'funnel' ->> 'signed_up')::int),
  'a student without a target band is not counted as onboarded');
select ok(
  ((public.admin_beta_review(1) -> 'funnel' ->> 'onboarded')::int) >= 1,
  'a student with a target band is');

select * from finish();
rollback;
