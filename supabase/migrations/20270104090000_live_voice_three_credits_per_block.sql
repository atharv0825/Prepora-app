-- Live voice examiner: 3 credits + 3 per started 3 minutes (was 2 + 2), so the included minutes
-- earn more than Gemini Live's worst-case cost too (2026-12 margin review: ~₹2.04 a minute worst
-- case against ~₹2.24 a Platinum credit; 1 credit a minute now, plus the start). Extra minutes stay
-- at twice the usual rate: 6 + 6 per started 3 minutes.
-- Same rule as liveVoiceCredits() in packages/shared/src/api/examiner-live.ts and
-- supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).

-- "start" holds the most a session can cost: 3 + 3 × 7 blocks (20 minutes); extra: twice that.
update public.credit_costs
set credits = 24,
    label = 'Live AI voice examiner, by time'
where action_key = 'premium_voice';

update public.credit_costs
set credits = 48
where action_key = 'premium_voice_extra';

create or replace function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 3 + 3 * least(7, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 1200) / 180.0)::integer));
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice examiner session of p_seconds: 3 + 3 per started 3 minutes (1–7 blocks, 20 minutes max).';

comment on function public.live_voice_credits_for(integer, boolean) is
  'Credits kept for a live voice session of p_seconds: the usual rate (3 + 3 per started 3 minutes), twice that for extra minutes.';
