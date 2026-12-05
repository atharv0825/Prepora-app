-- Full mock tests per week (20270102090000_mock_tests_weekly.sql): Gold 2, Platinum 4, Free none;
-- the week starts Monday in the student's time zone; given-up tests count; one at a time.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('e3000000-0000-0000-0000-000000000001', 'mock-plat@prepora.test'),
  ('e3000000-0000-0000-0000-000000000002', 'mock-free@prepora.test'),
  ('e3000000-0000-0000-0000-000000000003', 'mock-gold@prepora.test');
insert into public.profiles (id, plan, timezone) values
  ('e3000000-0000-0000-0000-000000000001', 'platinum', 'Asia/Kolkata'),
  ('e3000000-0000-0000-0000-000000000002', 'free', 'UTC'),
  ('e3000000-0000-0000-0000-000000000003', 'gold', 'UTC')
on conflict (id) do update set plan = excluded.plan, timezone = excluded.timezone;

select results_eq(
  $$ select id::text, (limits ->> 'mock_tests')::int from public.plans order by id $$,
  $$ values ('free', 0), ('gold', 2), ('platinum', 4) $$,
  'mock tests a week: Gold 2, Platinum 4, Free none');

-- The week: Monday 00:00 in the student's time zone, seven days long.
select is(
  (select extract(isodow from week_start at time zone 'Asia/Kolkata')::int from public.user_local_week('e3000000-0000-0000-0000-000000000001')),
  1, 'the week starts on Monday, in the student''s time zone');
select is(
  (select resets_at - week_start from public.user_local_week('e3000000-0000-0000-0000-000000000001')),
  interval '7 days', '…and lasts a week');

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- Platinum: four this week (each given up before the next), then refused until Monday.
set local role authenticated;
select pg_temp.sign_in('e3000000-0000-0000-0000-000000000001');
create temp table starts (n int, ok text);
do $$
begin
  for i in 1..4 loop
    insert into starts values (i, public.start_mock_test('academic') ->> 'ok');
    perform public.abandon_mock_test((select id from public.mock_tests where status = 'in_progress' limit 1));
  end loop;
end;
$$;
select is((select count(*) from starts where ok = 'true'), 4::bigint, 'Platinum starts four mock tests this week (given-up ones count)');
create temp table fifth as select public.start_mock_test('academic') as r;
create temp table week as select public.get_my_mock_week() as w;
reset role;
select is((select r ->> 'code' from fifth), 'allowance_exceeded', 'a fifth this week is refused');
select is((select (r ->> 'limit')::int from fifth), 4, '…with the weekly limit');
select ok((select (r ->> 'resets_at')::timestamptz > now() from fifth), '…and when the next week starts');
select is((select (w ->> 'used')::int from week), 4, 'get_my_mock_week: 4 used');

-- Last week's tests don't count.
update public.mock_tests set started_at = started_at - interval '8 days' where user_id = 'e3000000-0000-0000-0000-000000000001';
select is(public.mock_tests_this_week('e3000000-0000-0000-0000-000000000001'), 0, 'a new week starts from 0');

-- Free: not in the plan.
set local role authenticated;
select pg_temp.sign_in('e3000000-0000-0000-0000-000000000002');
create temp table free_try as select public.start_mock_test('academic') as r;
reset role;
select is((select (r ->> 'limit')::int from free_try), 0, 'Free can''t start a mock test (limit 0)');

select * from finish();
rollback;
