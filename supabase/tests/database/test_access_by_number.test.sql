-- Which plan opens a Reading / Listening test: by its number (test_access_rules), unless set by
-- hand (plan_override). Run: supabase test db
begin;
select plan(17);

insert into auth.users (id, email) values
  ('4f100000-0000-0000-0000-000000000001', 'access-admin@prepora.test'),
  ('4f100000-0000-0000-0000-000000000002', 'access-editor@prepora.test');
insert into public.profiles (id, full_name, role) values
  ('4f100000-0000-0000-0000-000000000001', 'Access Admin', 'admin'),
  ('4f100000-0000-0000-0000-000000000002', 'Access Editor', 'content_editor')
on conflict (id) do update set role = excluded.role;

select is((select array_agg(array[module, free_tests::text, gold_tests::text] order by module) from public.test_access_rules),
  array[array['listening', '2', '30'], array['reading', '2', '30']], 'defaults: Free 2 tests, Gold 30');

-- Small limits, so a few tests show every plan (rolled back at the end).
update public.test_access_rules set free_tests = 1, gold_tests = 2;
delete from public.reading_tests;
delete from public.listening_tests;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"4f100000-0000-0000-0000-000000000002","role":"authenticated"}', true);

insert into public.reading_tests (test_type, created_by) select 'academic', auth.uid() from generate_series(1, 3);
insert into public.reading_tests (test_type, created_by) values ('general', auth.uid());
insert into public.listening_tests (created_by) select auth.uid() from generate_series(1, 3);

select results_eq($$ select test_type::text, test_no, min_plan::text from public.reading_tests order by test_type, test_no $$,
  $$ values ('academic', 1, 'free'), ('academic', 2, 'gold'), ('academic', 3, 'platinum'), ('general', 1, 'free') $$,
  'Reading: plan by number, per type');
select results_eq($$ select test_no, min_plan::text from public.listening_tests order by test_no $$,
  $$ values (1, 'free'), (2, 'gold'), (3, 'platinum') $$, 'Listening: plan by number');

-- A bonus: test 3 open to Free.
update public.reading_tests set plan_override = 'free' where test_type = 'academic' and test_no = 3;
select is((select min_plan::text from public.reading_tests where test_type = 'academic' and test_no = 3), 'free', 'an override wins over the number');
update public.reading_tests set title = 'Renamed' where test_type = 'academic' and test_no = 3;
select is((select min_plan::text from public.reading_tests where test_type = 'academic' and test_no = 3), 'free', 'other edits keep the override');
update public.reading_tests set plan_override = null where test_type = 'academic' and test_no = 3;
select is((select min_plan::text from public.reading_tests where test_type = 'academic' and test_no = 3), 'platinum', 'clearing it goes back to the number');

-- min_plan sent on insert is ignored (the number decides); plan_override on insert is kept.
insert into public.listening_tests (min_plan, created_by) values ('free', auth.uid());
select is((select array[min_plan::text, plan_override::text] from public.listening_tests where test_no = 4), array['platinum', null], 'min_plan on insert is ignored');
update public.listening_tests set plan_override = 'free' where test_no = 4;
update public.listening_tests set min_plan = 'gold' where test_no = 1;
select is((select array[min_plan::text, plan_override::text] from public.listening_tests where test_no = 1), array['gold', 'gold'], 'update of min_plan pins it');

-- Moving a Reading test to the other type: a new number, a new plan.
update public.reading_tests set test_type = 'general' where test_type = 'academic' and test_no = 1;
select is((select min_plan::text from public.reading_tests where test_type = 'general' and test_no = 2), 'gold', 'a new number re-works the plan');

-- Changing the limits: admins only, audited, and tests follow (overrides don't).
select throws_ok($$ select public.admin_set_test_access('reading', 5, null) $$, '42501', 'admins only', 'an editor can''t change the limits');
select is((select count(*)::int from public.test_access_rules), 2, 'staff can read the limits');

select set_config('request.jwt.claims', '{"sub":"4f100000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.admin_set_test_access('listening', 3, null) $$, 'an admin changes the limits');
select results_eq($$ select test_no, min_plan::text from public.listening_tests order by test_no $$,
  $$ values (1, 'gold'), (2, 'free'), (3, 'free'), (4, 'free') $$, 'tests by number follow the new limits; overrides stay');
select lives_ok($$ select public.admin_set_test_access('listening', 1, 2) $$, 'and back');
select is((select min_plan::text from public.listening_tests where test_no = 3), 'platinum', 'past Gold''s limit: Platinum');
select throws_ok($$ select public.admin_set_test_access('listening', 5, 2) $$, '23514', null, 'Gold can''t open fewer tests than Free');

reset role;
select ok(exists (select 1 from public.audit_log where action = 'test_access.update' and entity_id = 'listening'), 'the change is in the audit log');

select * from finish();
rollback;
