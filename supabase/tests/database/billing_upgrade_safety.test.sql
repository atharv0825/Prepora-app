-- Prorated upgrade credits and the billing_checkouts table.
-- Run: supabase test db
begin;
select plan(5);

insert into auth.users (id, email) values ('a9000000-0000-0000-0000-000000000001', 'prorate@prepora.test');

create function pg_temp.ev(p_id text, p_event jsonb) returns jsonb language sql as $$
  select public.billing_apply_event((public.billing_record_event('razorpay', p_id, 't', '{}') ->> 'id')::bigint, p_event)
$$;

-- A Gold month with a quarter of it left.
select pg_temp.ev('p1', jsonb_build_object('action', 'payment_completed', 'user_id', 'a9000000-0000-0000-0000-000000000001',
  'price_id', 'in_gold_month', 'subscription_id', 'sub_OLD', 'payment_id', 'pay_1',
  'period_start', now() - interval '24 days', 'period_end', now() + interval '8 days'));

select pg_temp.ev('p2', jsonb_build_object('action', 'subscription_replaced', 'user_id', 'a9000000-0000-0000-0000-000000000001',
  'price_id', 'in_platinum_month', 'subscription_id', 'sub_NEW', 'replaces', 'sub_OLD',
  'payment_id', 'pay_UP', 'amount_minor', 7500, 'currency', 'INR'));

select is((select credits from public.billing_grants where user_id = 'a9000000-0000-0000-0000-000000000001' and kind = 'upgrade'),
  40, 'a quarter of the month left: a quarter of the 160 extra credits');
select is((select amount_minor from public.billing_grants where provider_payment_id = 'pay_UP'), 7500,
  'the upgrade payment is recorded');
select is((select plan::text from public.profiles where id = 'a9000000-0000-0000-0000-000000000001'), 'platinum', 'Platinum at once');
select ok(not has_table_privilege('authenticated', 'public.billing_checkouts', 'select'), 'students can''t read checkouts');
select ok(not has_table_privilege('authenticated', 'public.billing_checkouts', 'insert'), 'or add them');

select * from finish();
rollback;
