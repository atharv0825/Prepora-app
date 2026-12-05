-- Live voice examiner, extra minutes (after the month's included ones): 5 credits + 5 per started
-- 3 minutes (was twice the usual rate, 8 + 8). A 12-minute extra session is at most 25 credits
-- (~₹47 from plan credits, ~₹66 from top-ups) against ~₹25–35 of Gemini Live in the worst case.
-- Included minutes stay 4 + 4. Same rule as liveVoiceCredits(seconds, extra) in
-- packages/shared/src/api/examiner-live.ts and supabase/functions/_shared/live.ts
-- (tests/contract.test.ts checks the numbers).

-- The hold: a whole 12-minute extra session, 5 + 5 × 4 blocks.
update public.credit_costs
set credits = 25
where action_key = 'premium_voice_extra';

create or replace function public.live_voice_credits_for(p_seconds integer, p_extra boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_extra, false)
    then 5 + 5 * least(4, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 720) / 180.0)::integer))
    else public.live_voice_credits(p_seconds)
  end;
$$;

comment on function public.live_voice_credits_for(integer, boolean) is
  'Credits kept for a live voice session of p_seconds: included 4 + 4 per started 3 minutes, extra minutes 5 + 5 (12 minutes max).';
