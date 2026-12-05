-- Follows 20270104090000_live_voice_three_credits_per_block.sql (3 + 3, already on develop).
-- Live voice examiner: 4 credits + 4 per started 3 minutes (was 3 + 3, before that 2 + 2), so the included minutes
-- earn more than Gemini Live's worst-case cost too (2026-12 margin review: ~₹2.04–2.90 a minute
-- worst case against ~₹2.99 a minute at a Platinum credit's ~₹2.24, plus the start). Extra minutes
-- stay at twice the usual rate: 8 + 8 per started 3 minutes.
-- Platinum's daily credit cap (Speaking only) goes from 60 to 90, so an extra-minutes session
-- (a 64-credit hold) can still start after a few Speaking parts that day.
-- Same rule as liveVoiceCredits() in packages/shared/src/api/examiner-live.ts and
-- supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).

-- "start" holds the most a session can cost: 4 + 4 × 7 blocks (20 minutes); extra: twice that.
update public.credit_costs
set credits = 32,
    label = 'Live AI voice examiner, by time'
where action_key = 'premium_voice';

update public.credit_costs
set credits = 64
where action_key = 'premium_voice_extra';

create or replace function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 4 + 4 * least(7, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 1200) / 180.0)::integer));
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice examiner session of p_seconds: 4 + 4 per started 3 minutes (1–7 blocks, 20 minutes max).';

comment on function public.live_voice_credits_for(integer, boolean) is
  'Credits kept for a live voice session of p_seconds: the usual rate (4 + 4 per started 3 minutes), twice that for extra minutes.';

-- Platinum: daily credit cap 90 (Speaking credits only).
update public.plans
set limits = jsonb_set(limits, '{daily_credit_cap}', '90')
where id = 'platinum';
