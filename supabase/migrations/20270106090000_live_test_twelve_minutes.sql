-- Live voice examiner: a test lasts at most 12 minutes (was 20). The app runs the parts on a
-- 12-minute plan with a visible timer and moves on when a question isn't answered within 10
-- seconds, so a session can never cost more than 12 minutes of Gemini Live.
-- Same rule as liveVoiceCredits() / LIVE_SESSION_MINUTES in packages/shared/src/api/examiner-live.ts
-- and supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).

-- "start" holds the most a session can cost: 4 + 4 × 4 blocks (12 minutes); extra: twice that.
update public.credit_costs
set credits = 20,
    label = 'Live AI voice examiner, by time'
where action_key = 'premium_voice';

update public.credit_costs
set credits = 40
where action_key = 'premium_voice_extra';

create or replace function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 4 + 4 * least(4, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 720) / 180.0)::integer));
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice examiner session of p_seconds: 4 + 4 per started 3 minutes (1–4 blocks, 12 minutes max).';

-- A session that was never stopped counts as its whole allowed length: now 12 minutes.
create or replace function public.live_voice_seconds_used(p_user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(least(
           greatest(0, extract(epoch from coalesce(s.live_ended_at, now()) - s.live_started_at)),
           coalesce(s.live_max_seconds, 720)
         ))::integer, 0)
  from public.speaking_sessions s
  where s.user_id = p_user_id
    and not s.live_extra
    and s.live_started_at >= (public.allowance_period_start()::timestamp at time zone 'UTC');
$$;
