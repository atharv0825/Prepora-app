-- Live voice examiner: 2 credits per started 3 minutes (was 1), after the 2026-12 margin review.
-- At 1 credit per block a Platinum student spending every credit on 20-minute live sessions could
-- cost more in Gemini Live than the plan earns (worst case ~$0.033/min against ~$0.03/credit).
-- Same rule as liveVoiceCredits() in packages/shared/src/api/examiner-live.ts and
-- supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).

-- "start" holds the most a session can cost: 2 + 2 × 7 blocks (20 minutes).
update public.credit_costs
set credits = 16,
    label = 'Live AI voice examiner, by time'
where action_key = 'premium_voice';

create or replace function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 2 + 2 * least(7, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 1200) / 180.0)::integer));
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice examiner session of p_seconds: 2 + 2 per started 3 minutes (1–7 blocks, 20 minutes max).';
