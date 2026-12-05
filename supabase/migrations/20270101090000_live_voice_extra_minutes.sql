-- Live voice examiner: extra minutes paid with credits once the month's included minutes
-- (plans.limits.live_voice_minutes, Platinum 120) are used. Top-up credits (or any credits) then
-- buy more live time at LIVE_VOICE_EXTRA_MULTIPLIER × the usual rate: 4 + 4 per started
-- 3 minutes, so each extra minute earns more than Gemini Live's worst-case cost (2026-12 margin
-- review). Same rule as liveVoiceCredits(seconds, extra) in packages/shared/src/api/examiner-live.ts
-- and supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).
--
--   1. credit_costs: + premium_voice_extra (the hold: a whole 20-minute extra session, 32 credits).
--      An admin can turn it off (is_active = false) to make the monthly minutes a hard limit again.
--   2. speaking_sessions.live_extra: the session was paid at the extra rate. Extra sessions don't
--      count against the included minutes.
--   3. live_voice_credits_for(seconds, extra)
--   4. live_voice_seconds_used / get_my_live_voice: included sessions only; + extra_available

-- ── 1. credit_costs ─────────────────────────────────────────────────────────────────────────
insert into public.credit_costs (action_key, label, credits, required_feature, model, est_cost_usd)
values ('premium_voice_extra', 'Live AI voice examiner, extra minutes', 32, 'premium_voice', 'gemini-live', 0.2200)
on conflict (action_key) do nothing;

-- ── 2. speaking_sessions.live_extra ─────────────────────────────────────────────────────────
alter table public.speaking_sessions
  add column live_extra boolean not null default false;

comment on column public.speaking_sessions.live_extra is
  'This live session ran on extra minutes (the month''s included live_voice_minutes were used), paid at twice the usual credits (premium_voice_extra).';

-- ── 3. live_voice_credits_for(seconds, extra) ───────────────────────────────────────────────────
create function public.live_voice_credits_for(p_seconds integer, p_extra boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select public.live_voice_credits(p_seconds) * case when coalesce(p_extra, false) then 2 else 1 end;
$$;

comment on function public.live_voice_credits_for(integer, boolean) is
  'Credits kept for a live voice session of p_seconds: the usual rate (2 + 2 per started 3 minutes), twice that for extra minutes.';

-- ── 4. Included minutes only ────────────────────────────────────────────────────────────────
create or replace function public.live_voice_seconds_used(p_user_id uuid)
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
    and not s.live_extra
    and s.live_started_at >= (public.allowance_period_start()::timestamp at time zone 'UTC');
$$;

comment on function public.live_voice_seconds_used(uuid) is
  'Included live voice examiner seconds used this allowance period (1st of the month, UTC), each session capped at its allowed length; extra (paid) sessions don''t count. Service role only.';

create or replace function public.get_my_live_voice()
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
    'resets_at', ((public.allowance_period_start() + interval '1 month')::timestamp at time zone 'UTC'),
    'extra_available', coalesce((select c.is_active from public.credit_costs c where c.action_key = 'premium_voice_extra'), false)
  );
end;
$$;

comment on function public.get_my_live_voice() is
  'The signed-in student''s live voice examiner minutes this month: limit_minutes, used_seconds, resets_at, extra_available (LiveVoiceUsage in packages/shared/src/api/examiner-live.ts).';

revoke all on function public.live_voice_credits_for(integer, boolean) from public, anon;
