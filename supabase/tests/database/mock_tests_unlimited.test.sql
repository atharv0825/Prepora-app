-- Full mock tests have no monthly limit (20270102090000_mock_tests_unlimited.sql): a plan that
-- includes them (Gold, Platinum) can start as many as it likes, one at a time; Free can't.
begin;
select plan(5);

insert into auth.users (id, email) values
  ('e3000000-0000-0000-0000-000000000001', 'mock-plat@prepora.test'),
  ('e3000000-0000-0000-0000-000000000002', 'mock-free@prepora.test');
insert into public.profiles (id, plan) values
  ('e3000000-0000-0000-0000-000000000001', 'platinum'),
  ('e3000000-0000-0000-0000-000000000002', 'free')
on conflict (id) do update set plan = excluded.plan;

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- Platinum (4 a month before): six mock tests in a row, each given up before the next.
set local role authenticated;
select pg_temp.sign_in('e3000000-0000-0000-0000-000000000001');
create temp table starts (n int, ok text);
do $$
begin
  for i in 1..6 loop
    insert into starts values (i, public.start_mock_test('academic') ->> 'ok');
    perform public.abandon_mock_test((select id from public.mock_tests where status = 'in_progress' limit 1));
  end loop;
end;
$$;
select is((select count(*) from starts where ok = 'true'), 6::bigint, 'Platinum starts six mock tests in a month: no monthly limit');

-- Still one at a time.
select is(public.start_mock_test('academic') ->> 'ok', 'true', 'a seventh starts');
select is(public.start_mock_test('general') ->> 'code', 'conflict', '…but not while one is in progress');

-- Free: not in the plan (same refusal shape as before, limit 0).
select pg_temp.sign_in('e3000000-0000-0000-0000-000000000002');
select is(public.start_mock_test('academic') - 'ok', '{"code": "allowance_exceeded", "type": "mock_tests", "used": 0, "limit": 0}'::jsonb,
  'Free can''t start a mock test');
reset role;

select is((select coalesce(sum(mock_tests_used), 0) from public.usage_allowance where user_id = 'e3000000-0000-0000-0000-000000000001'), 0::bigint,
  'mock tests no longer count against a monthly allowance');

select * from finish();
rollback;
