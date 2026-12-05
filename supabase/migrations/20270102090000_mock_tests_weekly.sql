-- Full mock tests: a weekly limit instead of a monthly one (2026-12). plans.limits.mock_tests is
-- now mock tests per WEEK (Gold 2, Platinum 4; 0 = not in the plan, Free). The week starts on
-- Monday at midnight in the student's time zone (profiles.timezone, else UTC), like the daily
-- full tests. Every mock test started that week counts, whatever its end (given up included).
-- Writing and Speaking inside a mock test still charge credits through their normal flows.
--
--   1. user_local_week(user): this week's start and when the next one starts
--   2. mock_tests_this_week(user): mock tests started this week
--   3. start_mock_test: checks the weekly limit (no more usage_allowance.mock_tests_used)
--   4. get_my_mock_week(): the signed-in student's limit, used and resets_at (the mock page)

-- ── 1. user_local_week ──────────────────────────────────────────────────────────────────────
create function public.user_local_week(p_user_id uuid, out week_start timestamptz, out resets_at timestamptz, out timezone text)
language sql
stable
set search_path = ''
as $$
  with tz as (
    select coalesce((select p.timezone from public.profiles p where p.id = p_user_id), 'UTC') as name
  ),
  monday as (
    -- date_trunc('week') is Monday (ISO).
    select tz.name, date_trunc('week', now() at time zone tz.name)::date as d from tz
  )
  select (monday.d::timestamp at time zone monday.name),
         ((monday.d + 7)::timestamp at time zone monday.name),
         monday.name
  from monday;
$$;

comment on function public.user_local_week(uuid) is
  'The student''s current week (Monday 00:00 in profiles.timezone, else UTC) and when the next starts.';

revoke all on function public.user_local_week(uuid) from public, anon, authenticated;

-- ── 2. mock_tests_this_week ─────────────────────────────────────────────────────────────────
create function public.mock_tests_this_week(p_user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from public.mock_tests m
  where m.user_id = p_user_id
    and m.started_at >= (select w.week_start from public.user_local_week(p_user_id) w);
$$;

revoke all on function public.mock_tests_this_week(uuid) from public, anon, authenticated;

-- ── 3. start_mock_test ──────────────────────────────────────────────────────────────────────
create or replace function public.start_mock_test(p_test_type public.ielts_test_type)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_open uuid;
  v_limit integer;
  v_used integer;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- One student's starts one at a time (two tabs can't both pass the weekly check).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('prepora.mock:' || v_user::text, 0));
  select id into v_open from public.mock_tests where user_id = v_user and status = 'in_progress';
  if v_open is not null then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'mock_test_id', v_open);
  end if;
  v_limit := coalesce((public.user_plan_limits(v_user) ->> 'mock_tests')::integer, 0);
  v_used := public.mock_tests_this_week(v_user);
  if v_used >= v_limit then
    return jsonb_build_object('ok', false, 'code', 'allowance_exceeded', 'type', 'mock_tests', 'used', v_used, 'limit', v_limit,
      'period', 'week', 'resets_at', (select w.resets_at from public.user_local_week(v_user) w));
  end if;
  insert into public.mock_tests (user_id, test_type) values (v_user, p_test_type) returning id into v_id;
  return jsonb_build_object('ok', true, 'mock_test_id', v_id, 'used', v_used + 1, 'limit', v_limit);
end;
$$;

comment on function public.start_mock_test(public.ielts_test_type) is
  'Starts a full mock test (M10-B4): plans.limits.mock_tests per week (Monday, student''s time zone); one in progress at a time.';

-- ── 4. get_my_mock_week ─────────────────────────────────────────────────────────────────────
create function public.get_my_mock_week()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_week record;
begin
  if v_user is null then
    raise exception 'sign in to see your mock tests' using errcode = '42501';
  end if;
  select * into v_week from public.user_local_week(v_user);
  return jsonb_build_object(
    'limit', coalesce((public.user_plan_limits(v_user) ->> 'mock_tests')::integer, 0),
    'used', public.mock_tests_this_week(v_user),
    'week_start', v_week.week_start,
    'resets_at', v_week.resets_at,
    'timezone', v_week.timezone
  );
end;
$$;

comment on function public.get_my_mock_week() is
  'The signed-in student''s full mock tests this week: limit, used, week_start, resets_at, timezone (MockWeek in packages/shared/src/api/mock-test.ts).';

revoke all on function public.get_my_mock_week() from public, anon;
grant execute on function public.get_my_mock_week() to authenticated;
