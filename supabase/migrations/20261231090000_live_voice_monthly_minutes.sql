-- Live voice examiner: a monthly limit in minutes (2026-12 margin review). Credits alone let a
-- Platinum student spend every credit on live sessions, which can cost more in Gemini Live than
-- the plan earns; 120 minutes a month (about 10 full tests) keeps Platinum profitable even at the
-- worst-case Live cost.
--
--   1. plans.limits: + live_voice_minutes (count; Platinum 120, others 0)
--   2. speaking_sessions.live_max_seconds: how long this session was allowed to run
--   3. live_voice_seconds_used(user): live seconds used this month (service role, examiner-live)
--   4. get_my_live_voice(): the signed-in student's minutes, for the start screen
--
-- The month is the allowance period (allowance_period_start(): the 1st, UTC), like the other
-- monthly allowances. Every session counts, whatever its end, because each one costs Gemini time.

-- ── 1. plans.limits ─────────────────────────────────────────────────────────────────────────
create or replace function public.plan_limits_valid(p_limits jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_limits) = 'object'
    -- counts
    and (
      select bool_and(coalesce(jsonb_typeof(p_limits -> k) = 'number' and (p_limits ->> k) ~ '^[0-9]+$', false))
      from unnest(array['monthly_credits', 'welcome_credits', 'daily_credit_cap', 'reading_tests',
                        'listening_tests', 'practice_sessions', 'mock_tests', 'daily_full_tests',
                        'live_voice_minutes']) as k
    )
    -- feature flags
    and (
      select bool_and(coalesce(jsonb_typeof(p_limits -> k) = 'boolean', false))
      from unnest(array['ocr', 'premium_voice', 'detailed_feedback']) as k
    )
    -- nothing else
    and not exists (
      select 1 from jsonb_object_keys(p_limits) as k
      where k not in ('monthly_credits', 'welcome_credits', 'daily_credit_cap', 'reading_tests',
                      'listening_tests', 'practice_sessions', 'mock_tests', 'daily_full_tests',
                      'live_voice_minutes', 'ocr', 'premium_voice', 'detailed_feedback')
    );
$$;

comment on function public.plan_limits_valid(jsonb) is
  'Contract for plans.limits (M3-C1, M10-C1): counts monthly_credits, welcome_credits, daily_credit_cap, '
  'reading_tests, listening_tests, practice_sessions, mock_tests, daily_full_tests, live_voice_minutes '
  '(ints ≥ 0); flags ocr, premium_voice, detailed_feedback; no other keys.';

-- Existing rows keep every value an admin may have tuned; only the new key is added.
update public.plans
set limits = limits || jsonb_build_object('live_voice_minutes', case id when 'platinum' then 120 else 0 end)
where not limits ? 'live_voice_minutes';

-- ── 2. speaking_sessions.live_max_seconds ───────────────────────────────────────────────────
alter table public.speaking_sessions
  add column live_max_seconds integer check (live_max_seconds between 1 and 1200);

comment on column public.speaking_sessions.live_max_seconds is
  'How long this live session may run (seconds, at most 20 minutes): the minutes left this month when it started. The Gemini token expires then.';

-- ── 3. live_voice_seconds_used ──────────────────────────────────────────────────────────────
-- A session still running (or never stopped) counts up to its allowed length.
create function public.live_voice_seconds_used(p_user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(least(
           greatest(0, extract(epoch from coalesce(s.live_ended_at, now()) - s.live_started_at)),
           coalesce(s.live_max_seconds, 1200)
         ))::integer, 0)
  from public.speaking_sessions s
  where s.user_id = p_user_id
    and s.live_started_at >= (public.allowance_period_start()::timestamp at time zone 'UTC');
$$;

comment on function public.live_voice_seconds_used(uuid) is
  'Live voice examiner seconds used this allowance period (1st of the month, UTC), each session capped at its allowed length. Service role only.';

revoke all on function public.live_voice_seconds_used(uuid) from public, anon, authenticated;
grant execute on function public.live_voice_seconds_used(uuid) to service_role;

-- ── 4. get_my_live_voice ────────────────────────────────────────────────────────────────────
-- Takes no user id: it always answers for auth.uid(). SECURITY DEFINER because
-- live_voice_seconds_used is service-role only.
create function public.get_my_live_voice()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan public.plan_tier;
begin
  if v_user is null then
    raise exception 'sign in to see your live minutes' using errcode = '42501';
  end if;
  v_plan := coalesce((select p.plan from public.profiles p where p.id = v_user), 'free');
  return jsonb_build_object(
    'limit_minutes', coalesce(((select pl.limits from public.plans pl where pl.id = v_plan) ->> 'live_voice_minutes')::integer, 0),
    'used_seconds', public.live_voice_seconds_used(v_user),
    'resets_at', ((public.allowance_period_start() + interval '1 month')::timestamp at time zone 'UTC')
  );
end;
$$;

comment on function public.get_my_live_voice() is
  'The signed-in student''s live voice examiner minutes this month: limit_minutes, used_seconds, resets_at (LiveVoiceUsage in packages/shared/src/api/examiner-live.ts).';

revoke all on function public.get_my_live_voice() from public, anon;
grant execute on function public.get_my_live_voice() to authenticated;
