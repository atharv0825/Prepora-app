-- Plan test counts (2026-12). Gold includes 30 Reading and 30 Listening tests, Platinum 50 of
-- each; a student may do all of them in one month. Nothing new is capped: paid plans already
-- have no Reading/Listening limit (20270103090000_limits_speaking_only), Free keeps its monthly
-- allowance. Practice sessions were never counted by anything and go from the student's view.
--
--   1. plans.limits: reading_tests / listening_tests = Gold 30, Platinum 50; practice_sessions 0
--      everywhere (the key stays: plan_limits_valid requires it)
--   2. credits_summary (get_my_credits, admin_user_credits): on a plan with no monthly cap
--      (daily_full_tests > 0) "used" is the number of different tests of that section finished
--      this month, not the Free counter (which paid plans never move); no practice_sessions row

-- ── 1. plans.limits ─────────────────────────────────────────────────────────────────────────
update public.plans
set limits = limits || jsonb_build_object('reading_tests', 30, 'listening_tests', 30)
where id = 'gold';

update public.plans
set limits = limits || jsonb_build_object('reading_tests', 50, 'listening_tests', 50)
where id = 'platinum';

update public.plans set limits = jsonb_set(limits, '{practice_sessions}', '0');

-- ── 2. credits_summary ──────────────────────────────────────────────────────────────────────
create or replace function public.credits_summary(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plan public.plan_tier;
  v_limits jsonb;
  v_period date := public.allowance_period_start();
  v_usage public.usage_allowance%rowtype;
  v_open boolean;
  v_reading integer;
  v_listening integer;
begin
  v_plan := coalesce((select p.plan from public.profiles p where p.id = p_user_id), 'free');
  v_limits := (select pl.limits from public.plans pl where pl.id = v_plan);
  select * into v_usage from public.usage_allowance a where a.user_id = p_user_id and a.period_start = v_period;

  -- No monthly cap on this plan: count the different tests finished since the 1st (UTC).
  v_open := coalesce((v_limits ->> 'daily_full_tests')::integer, 0) > 0;
  if v_open then
    select count(distinct t.test_id) filter (where t.module = 'reading'),
           count(distinct t.test_id) filter (where t.module = 'listening')
      into v_reading, v_listening
    from public.test_attempts t
    where t.user_id = p_user_id and t.created_at >= v_period::timestamp at time zone 'UTC';
  else
    v_reading := coalesce(v_usage.reading_tests_used, 0);
    v_listening := coalesce(v_usage.listening_tests_used, 0);
  end if;

  return jsonb_build_object(
    'plan', v_plan,
    'balance', public.credit_balance(p_user_id),
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'source', b.source, 'granted', b.granted, 'remaining', b.remaining,
               'expires_at', b.expires_at)
             order by b.expires_at asc nulls last, b.created_at, b.id)
      from public.credit_buckets b
      where b.user_id = p_user_id and b.remaining > 0 and (b.expires_at is null or b.expires_at > now())
    ), '[]'::jsonb),
    'spent_today', public.credits_spent_today(p_user_id),
    'daily_cap', coalesce((v_limits ->> 'daily_credit_cap')::integer, 0),
    'period_start', v_period,
    'allowances', jsonb_build_array(
      jsonb_build_object('type', 'reading_tests', 'used', v_reading,
                         'limit', coalesce((v_limits ->> 'reading_tests')::integer, 0)),
      jsonb_build_object('type', 'listening_tests', 'used', v_listening,
                         'limit', coalesce((v_limits ->> 'listening_tests')::integer, 0)),
      jsonb_build_object('type', 'mock_tests', 'used', coalesce(v_usage.mock_tests_used, 0),
                         'limit', coalesce((v_limits ->> 'mock_tests')::integer, 0))
    )
  );
end;
$$;

comment on function public.credits_summary(uuid) is
  'CreditBalance JSON for one user (M3-B5/M3-A2): on paid plans Reading/Listening "used" = different tests finished this month (2026-12). Internal: get_my_credits and admin_user_credits call it.';

revoke all on function public.credits_summary(uuid) from public, anon, authenticated;
