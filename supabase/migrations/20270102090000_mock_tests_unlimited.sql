-- Full mock tests: no monthly limit (2026-12). A plan either includes mock tests or not:
-- plans.limits.mock_tests > 0 means included and unlimited (Gold, Platinum); 0 means not in the
-- plan (Free). Each mock test still charges credits for the AI parts (Writing, Speaking) through
-- their normal flows, so the credits and the daily credit cap are what bound use.
--
-- start_mock_test no longer counts usage_allowance.mock_tests_used. A plan without mock tests is
-- still refused with the same allowance_exceeded shape (limit 0), so the app's message is unchanged.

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
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select id into v_open from public.mock_tests where user_id = v_user and status = 'in_progress';
  if v_open is not null then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'mock_test_id', v_open);
  end if;
  if coalesce((public.user_plan_limits(v_user) ->> 'mock_tests')::integer, 0) <= 0 then
    return jsonb_build_object('ok', false, 'code', 'allowance_exceeded', 'type', 'mock_tests', 'used', 0, 'limit', 0);
  end if;
  insert into public.mock_tests (user_id, test_type) values (v_user, p_test_type) returning id into v_id;
  return jsonb_build_object('ok', true, 'mock_test_id', v_id);
end;
$$;

comment on function public.start_mock_test(public.ielts_test_type) is
  'Starts a full mock test (M10-B4). Unlimited on plans that include mock tests (plans.limits.mock_tests > 0); one in progress at a time.';
