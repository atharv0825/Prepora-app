-- Live voice examiner charged by the time really used (2026-12-06). Was 4 + 4 per started 3 minutes
-- (extra: 5 + 5), so a 6-minute test cost as much as a full one and a 96-second one 8 credits.
-- Now a full 12-minute session costs 20 credits (extra minutes: 25), the same as before, and a
-- shorter one its share by the second, rounded up to a whole credit, at least 1.
-- The holds (credit_costs premium_voice 20, premium_voice_extra 25) don't change.
-- Same rule as liveVoiceCredits(seconds, extra) in packages/shared/src/api/examiner-live.ts and
-- supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).

create or replace function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 720) * 20 / 720.0)::integer);
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice session of p_seconds on included minutes: 20 for the full 12 minutes, a shorter one its share, rounded up (at least 1).';

create or replace function public.live_voice_credits_for(p_seconds integer, p_extra boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_extra, false)
    then greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 720) * 25 / 720.0)::integer)
    else public.live_voice_credits(p_seconds)
  end;
$$;

comment on function public.live_voice_credits_for(integer, boolean) is
  'Credits kept for a live voice session of p_seconds: by the time used, 20 (included) or 25 (extra minutes) for the full 12 minutes, rounded up (at least 1).';
