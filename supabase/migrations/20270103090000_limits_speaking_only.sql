-- Limits for Speaking only (2026-12). Reading, Listening and Writing have no daily limits on the
-- paid plans any more; Speaking (the costly AI part) keeps them:
--
--   1. daily_capped_action(key): the actions under the daily credit cap: speaking_p1/p2/p3,
--      premium_voice, premium_voice_extra.
--   2. credits_spent_today counts those actions only, and spend_credits checks the cap for them
--      only. Writing and OCR are bounded by the balance alone.
--   3. use_daily_test / get_my_daily_tests: plans.limits.daily_full_tests applies to Speaking
--      only. Reading, Listening and Writing count nothing (Free keeps its monthly Reading and
--      Listening allowance through record_test_attempt).

-- ── 1. daily_capped_action ──────────────────────────────────────────────────────────────────
create function public.daily_capped_action(p_action_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_action_key in ('speaking_p1', 'speaking_p2', 'speaking_p3', 'premium_voice', 'premium_voice_extra'), false);
$$;

comment on function public.daily_capped_action(text) is
  'Is this action under the daily credit cap? Speaking only (parts and the live voice examiner), 2026-12.';

revoke all on function public.daily_capped_action(text) from public, anon;

-- ── 2. The daily credit cap: Speaking credits only ──────────────────────────────────────────
create or replace function public.credits_spent_today(p_user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(-sum(l.delta), 0)::integer
  from public.credit_ledger l
  where l.user_id = p_user_id
    and l.reason in ('spend', 'refund')
    and exists (
      select 1 from public.credit_ledger s
      where s.reservation_id = l.reservation_id
        and s.reason = 'spend'
        and s.user_id = p_user_id
        and s.created_at >= public.credit_day_start()
        and public.daily_capped_action(s.action_key)
    );
$$;

comment on function public.credits_spent_today(uuid) is
  'Speaking credits kept today (UTC): what counts toward the daily credit cap (spends minus their refunds).';

create or replace function public.spend_credits(p_user_id uuid, p_action_key text, p_ref_id uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cost integer;
  v_feature text;
  v_limits jsonb;
  v_balance integer;
  v_cap integer;
  v_spent integer;
  v_need integer;
  v_take integer;
  v_reservation uuid := gen_random_uuid();
  v_bucket record;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'unknown user' using errcode = '22023';
  end if;

  select c.credits, c.required_feature into v_cost, v_feature
  from public.credit_costs c
  where c.action_key = p_action_key and c.is_active;
  if not found then
    raise exception 'unknown or inactive action: %', p_action_key using errcode = '22023';
  end if;

  perform public.lock_user_credits(p_user_id);

  v_limits := public.user_plan_limits(p_user_id);

  -- 1. Feature flag (OCR, AI generation, natural voice).
  if v_feature is not null and not coalesce((v_limits ->> v_feature)::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'feature_not_in_plan',
      'action_key', p_action_key, 'credits', v_cost, 'feature', v_feature);
  end if;

  v_balance := public.credit_balance(p_user_id);
  v_spent := public.credits_spent_today(p_user_id);
  v_cap := coalesce((v_limits ->> 'daily_credit_cap')::integer, 0);

  -- 2. Enough credits? (Checked before the cap: waiting until tomorrow wouldn't help.)
  if v_balance < v_cost then
    return jsonb_build_object('ok', false, 'code', 'insufficient_credits',
      'action_key', p_action_key, 'credits', v_cost, 'balance', v_balance);
  end if;

  -- 3. Daily cap (anti-abuse): Speaking only (speaking parts and the live voice examiner).
  if public.daily_capped_action(p_action_key) and v_spent + v_cost > v_cap then
    return jsonb_build_object('ok', false, 'code', 'daily_cap_reached',
      'action_key', p_action_key, 'credits', v_cost, 'daily_cap', v_cap, 'spent_today', v_spent);
  end if;

  -- 4. Spend from the bucket that expires first (never-expiring buckets last, oldest first).
  v_need := v_cost;
  for v_bucket in
    select b.id, b.remaining
    from public.credit_buckets b
    where b.user_id = p_user_id
      and b.remaining > 0
      and (b.expires_at is null or b.expires_at > now())
    order by b.expires_at asc nulls last, b.created_at asc, b.id
    for update
  loop
    exit when v_need = 0;
    v_take := least(v_bucket.remaining, v_need);
    update public.credit_buckets set remaining = remaining - v_take where id = v_bucket.id;
    insert into public.credit_ledger (user_id, bucket_id, delta, reason, action_key, ref_id, reservation_id)
    values (p_user_id, v_bucket.id, -v_take, 'spend', p_action_key, p_ref_id, v_reservation);
    v_need := v_need - v_take;
  end loop;

  if v_need > 0 then
    -- Can't happen under the lock (balance was checked); fail loudly rather than overspend.
    raise exception 'credit balance changed during spend' using errcode = '40001';
  end if;

  return jsonb_build_object('ok', true, 'reservation_id', v_reservation,
    'action_key', p_action_key, 'credits', v_cost,
    'balance_after', v_balance - v_cost, 'spent_today', v_spent + v_cost);
end;
$$;

-- ── 3. Daily new full tests: Speaking only ──────────────────────────────────────────────────
create or replace function public.use_daily_test(
  p_user_id uuid,
  p_module public.practice_module,
  p_part smallint,
  p_item_id uuid,
  p_dry boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_day record;
  v_used integer;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'unknown user' using errcode = '22023';
  end if;
  if not coalesce(case p_module when 'writing' then p_part in (1, 2)
                                when 'speaking' then p_part in (1, 2, 3)
                                else p_part = 0 end, false) then
    raise exception 'invalid part % for %', p_part, p_module using errcode = '22023';
  end if;

  -- The daily limit is for Speaking only (2026-12): Reading, Listening and Writing are open.
  v_limit := case when p_module = 'speaking' then coalesce((public.user_plan_limits(p_user_id) ->> 'daily_full_tests')::integer, 0) else 0 end;
  select * into v_day from public.user_local_day(p_user_id);

  if not p_dry then
    insert into public.daily_test_usage (user_id, day, module, part) values (p_user_id, v_day.day, p_module, p_part)
    on conflict do nothing;
  end if;
  select u.used into v_used from public.daily_test_usage u
  where u.user_id = p_user_id and u.day = v_day.day and u.module = p_module and u.part = p_part
  for update;
  v_used := coalesce(v_used, 0);

  if v_limit = 0 or (p_item_id is not null and public.daily_item_done(p_user_id, p_module, p_part, p_item_id)) then
    return jsonb_build_object('ok', true, 'counted', false, 'module', p_module, 'used', v_used, 'limit', v_limit,
                              'resets_at', v_day.resets_at);
  end if;
  if v_used >= v_limit then
    return jsonb_build_object('ok', false, 'code', 'daily_tests_reached', 'module', p_module, 'used', v_used,
                              'limit', v_limit, 'resets_at', v_day.resets_at);
  end if;
  if not p_dry then
    update public.daily_test_usage u set used = u.used + 1
    where u.user_id = p_user_id and u.day = v_day.day and u.module = p_module and u.part = p_part;
  end if;
  return jsonb_build_object('ok', true, 'counted', not p_dry, 'module', p_module, 'used', v_used + (not p_dry)::int,
                            'limit', v_limit, 'resets_at', v_day.resets_at);
end;
$$;

create or replace function public.get_my_daily_tests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer;
  v_day record;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  v_limit := coalesce((public.user_plan_limits(v_user) ->> 'daily_full_tests')::integer, 0);
  select * into v_day from public.user_local_day(v_user);

  return jsonb_build_object(
    'applies', v_limit > 0,
    'timezone', v_day.timezone,
    'day', v_day.day,
    'resets_at', v_day.resets_at,
    'modules', (
      select jsonb_agg(jsonb_build_object('module', m.module, 'used', coalesce(u.used, 0), 'limit', case when m.module = 'speaking' then v_limit else 0 end) order by m.ord)
      from unnest(array['reading', 'listening', 'writing', 'speaking']::public.practice_module[]) with ordinality as m(module, ord)
      left join lateral (
        select max(d.used) as used from public.daily_test_usage d
        where d.user_id = v_user and d.day = v_day.day and d.module = m.module
      ) u on true
    )
  );
end;
$$;
