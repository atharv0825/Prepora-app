-- Monthly plan → 3-month exam pack. The pack is bought like any other (billing_apply_event); this
-- also ends the monthly subscription it replaces (event.switch_from), in the same transaction.
-- billing-webhook has already cancelled it at the provider. A cancelled subscription gives no
-- access (subscription_access_until), so the pack decides the plan from now.

create function public.billing_apply_pack_switch(p_id bigint, p_event jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_user uuid := (nullif(p_event ->> 'user_id', ''))::uuid;
begin
  v_result := public.billing_apply_event(p_id, p_event);
  if v_result ->> 'action' <> 'payment_completed' or v_result ->> 'result' <> 'applied' then
    return v_result; -- already processed, or nothing was bought
  end if;

  update public.subscriptions
  set status = 'cancelled', scheduled_price_id = null
  where id = (nullif(p_event ->> 'switch_from', ''))::uuid and user_id = v_user and kind = 'subscription';
  perform public.billing_sync_profile(v_user);
  return v_result || jsonb_build_object('result', 'switched_to_pack');
end;
$$;

comment on function public.billing_apply_pack_switch(bigint, jsonb) is
  'Applies an exam pack payment and ends the monthly subscription it replaces. Service role only.';

revoke all on function public.billing_apply_pack_switch(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.billing_apply_pack_switch(bigint, jsonb) to service_role;
