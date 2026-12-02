-- M10: the live AI voice examiner is charged by time: 2 credits, plus 1 for every started
-- 3 minutes (a 12-minute test = 6 credits). Gemini Live costs about the same per minute, so a
-- long session no longer costs more than it brings in.
--
--   start:  spend_credits('premium_voice') HOLDS the most a session can cost: 9 = 2 + 7 blocks
--           for the 20-minute session limit (LIVE_SESSION_MINUTES).
--   stop:   called the moment the test ends (also from the page closing): examiner-live stamps
--           speaking_sessions.live_ended_at, measures the time on the server (live_started_at →
--           live_ended_at) and calls settle_credits(reservation, keep) to give the rest back. A
--           session that broke off on our side still gets everything back (refund_credits).
--   finish: then only saves the transcript (after the answers have uploaded).
--
-- credits_spent_today now counts what a reservation finally kept (spend minus its refunds), so
-- a settled session counts its kept credits toward the daily cap instead of nothing.

alter table public.speaking_sessions add column live_ended_at timestamptz;
comment on column public.speaking_sessions.live_ended_at is
  'When the live voice examiner session stopped (examiner-live "stop"); its length sets the voice credits kept.';

update public.credit_costs
set credits = 9,
    label = 'Live AI voice examiner, by time',
    est_cost_usd = 0.13
where action_key = 'premium_voice';

-- ── Credits kept for a session of p_seconds ───────────────────────────────────────────────────
-- Same rule as liveVoiceCredits() in packages/shared/src/api/examiner-live.ts and
-- supabase/functions/_shared/live.ts (tests/contract.test.ts checks the numbers).
create function public.live_voice_credits(p_seconds integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select 2 + least(7, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), 1200) / 180.0)::integer));
$$;

comment on function public.live_voice_credits(integer) is
  'Credits kept for a live voice examiner session of p_seconds: 2 + 1 per started 3 minutes (1–7 blocks, 20 minutes max).';

-- ── Partial refund: keep p_keep credits of a reservation, give the rest back ──────────────────
create function public.settle_credits(p_reservation_id uuid, p_keep integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_spent integer;
  v_back integer;
  v_take integer;
  v_refunded integer := 0;
  v_row record;
begin
  select l.user_id, -sum(l.delta)::integer into v_user, v_spent
  from public.credit_ledger l
  where l.reservation_id = p_reservation_id and l.reason = 'spend'
  group by l.user_id;
  if v_user is null then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'reservation_id', p_reservation_id, 'refunded', 0, 'kept', 0);
  end if;

  perform public.lock_user_credits(v_user);

  if exists (select 1 from public.credit_ledger where reservation_id = p_reservation_id and reason = 'refund') then
    return jsonb_build_object('ok', true, 'status', 'already_refunded', 'reservation_id', p_reservation_id,
      'refunded', 0, 'kept', null, 'balance_after', public.credit_balance(v_user));
  end if;

  v_back := v_spent - least(greatest(coalesce(p_keep, 0), 0), v_spent);

  -- Give back from the last buckets debited first.
  for v_row in
    select l.bucket_id, -l.delta as amount, l.action_key, l.ref_id
    from public.credit_ledger l
    where l.reservation_id = p_reservation_id and l.reason = 'spend' and l.bucket_id is not null
    order by l.id desc
  loop
    exit when v_back <= 0;
    v_take := least(v_row.amount, v_back);
    update public.credit_buckets set remaining = remaining + v_take where id = v_row.bucket_id;
    insert into public.credit_ledger (user_id, bucket_id, delta, reason, action_key, ref_id, reservation_id)
    values (v_user, v_row.bucket_id, v_take, 'refund', v_row.action_key, v_row.ref_id, p_reservation_id);
    v_refunded := v_refunded + v_take;
    v_back := v_back - v_take;
  end loop;

  return jsonb_build_object('ok', true, 'status', 'settled', 'reservation_id', p_reservation_id,
    'refunded', v_refunded, 'kept', v_spent - v_refunded, 'balance_after', public.credit_balance(v_user));
end;
$$;

comment on function public.settle_credits(uuid, integer) is
  'Keeps p_keep credits of one spend_credits reservation and refunds the rest into the buckets it came from (M10, live voice examiner by time). Once per reservation. Service role only.';

revoke all on function public.settle_credits(uuid, integer) from public, anon, authenticated;
grant execute on function public.settle_credits(uuid, integer) to service_role;
revoke all on function public.live_voice_credits(integer) from public, anon;

-- ── Daily cap: what a reservation finally kept ────────────────────────────────────────────────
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
    );
$$;
