-- Monthly plans paid once, no autopay (20270108090000_monthly_paid_once.sql): billing_apply_event
-- for a one-time monthly payment (no subscription id), paying again early, upgrading, refunds.
-- Run: supabase test db
begin;
select plan(18);

insert into auth.users (id, email) values
  ('a8000000-0000-0000-0000-000000000001', 'month-once@prepora.test'),
  ('a8000000-0000-0000-0000-000000000002', 'month-paddle@prepora.test');
-- Start from zero: drop the sign-up grants (8 Free + 10 welcome) so the counts below are only the plan's.
delete from public.credit_buckets where user_id in ('a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002');

create function pg_temp.ev(p_provider text, p_id text, p_event jsonb) returns jsonb language sql as $$
  select public.billing_apply_event((public.billing_record_event(p_provider::public.payment_provider, p_id, 't', '{}') ->> 'id')::bigint, p_event)
$$;
create function pg_temp.credits() returns bigint language sql as $$
  select coalesce(sum(remaining), 0) from public.credit_buckets where user_id = 'a8000000-0000-0000-0000-000000000001'
$$;

-- ── A month of Gold, paid once ──────────────────────────────────────────────────────────────
select is(pg_temp.ev('razorpay', 'm1', '{"action":"payment_completed","user_id":"a8000000-0000-0000-0000-000000000001","price_id":"in_gold_month","order_id":"order_M1","payment_id":"pay_M1","amount_minor":29900,"currency":"INR"}') ->> 'result',
  'month_paid', 'a one-time payment for a monthly price is a month of the plan');
select is((select plan::text from public.profiles where id = 'a8000000-0000-0000-0000-000000000001'), 'gold', 'the student is on Gold');
select results_eq(
  $$ select kind::text, status::text, cancel_at_period_end from public.subscriptions where provider_subscription_id = 'order_M1' $$,
  $$ values ('subscription', 'active', true) $$,
  'recorded as a monthly plan that never renews by itself');
select ok((select current_period_end between now() + interval '27 days' and now() + interval '32 days' from public.subscriptions where provider_subscription_id = 'order_M1'),
  'for one month');
select is((select plan_expires_at from public.profiles where id = 'a8000000-0000-0000-0000-000000000001'),
  (select current_period_end from public.subscriptions where provider_subscription_id = 'order_M1'),
  'access ends with the month (no renewal grace)');
select is(pg_temp.credits(), 100::bigint, 'the month''s 100 credits at once');

-- ── Paid again before it ends: one month more on the same plan ──────────────────────────────
select is(pg_temp.ev('razorpay', 'm2', '{"action":"payment_completed","user_id":"a8000000-0000-0000-0000-000000000001","price_id":"in_gold_month","order_id":"order_M2","payment_id":"pay_M2","amount_minor":29900,"currency":"INR"}') ->> 'result',
  'month_paid', 'paying again early');
select is((select count(*) from public.subscriptions where user_id = 'a8000000-0000-0000-0000-000000000001'), 1::bigint, 'extends the same plan (no second row)');
select ok((select current_period_end between now() + interval '58 days' and now() + interval '63 days' from public.subscriptions where provider_subscription_id = 'order_M1'),
  'adds a month to its end');
select is(pg_temp.credits(), 200::bigint, 'and that month''s credits');

-- ── Upgrade to Platinum for the time left ───────────────────────────────────────────────────
select is(pg_temp.ev('razorpay', 'u1', jsonb_build_object('action', 'payment_completed', 'user_id', 'a8000000-0000-0000-0000-000000000001',
  'price_id', 'in_platinum_month', 'order_id', 'order_U', 'payment_id', 'pay_U', 'amount_minor', 60000, 'currency', 'INR',
  'upgrade_of', (select id from public.subscriptions where provider_subscription_id = 'order_M1'), 'upgrade_credits', '320')) ->> 'result',
  'month_upgraded', 'the upgrade payment upgrades the running months');
select is((select plan::text from public.profiles where id = 'a8000000-0000-0000-0000-000000000001'), 'platinum', 'now Platinum');
select ok((select current_period_end between now() + interval '58 days' and now() + interval '63 days' from public.subscriptions where provider_subscription_id = 'order_M1'),
  'same end date');
select is(pg_temp.credits(), 520::bigint, '+320 prorated credits');

-- ── Refunds take back the month they paid for ───────────────────────────────────────────────
select pg_temp.ev('razorpay', 'r2', '{"action":"refunded","payment_id":"pay_M2"}');
select ok((select status = 'active' and current_period_end between now() + interval '27 days' and now() + interval '32 days'
  from public.subscriptions where provider_subscription_id = 'order_M1'), 'refunding the second month takes that month off');
select pg_temp.ev('razorpay', 'r1', '{"action":"refunded","payment_id":"pay_M1"}');
select is((select status::text from public.subscriptions where provider_subscription_id = 'order_M1'), 'cancelled',
  'refunding the only month left ends the plan');

-- ── Paddle: a one-time transaction ──────────────────────────────────────────────────────────
select is(pg_temp.ev('paddle', 'p1', '{"action":"payment_completed","user_id":"a8000000-0000-0000-0000-000000000002","price_id":"anz_platinum_month","payment_id":"txn_P1","amount_minor":2400,"currency":"AUD"}') ->> 'result',
  'month_paid', 'a Paddle one-time transaction too');
select results_eq(
  $$ select plan_id::text, cancel_at_period_end from public.subscriptions where provider_subscription_id = 'txn_P1' $$,
  $$ values ('platinum', true) $$,
  'a Platinum month that never renews by itself');

select * from finish();
rollback;
