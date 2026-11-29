-- Monthly plan → exam pack: billing_apply_pack_switch.
-- Run: supabase test db
begin;
select plan(7);

insert into auth.users (id, email) values ('a8000000-0000-0000-0000-000000000001', 'switch@prepora.test');

select public.billing_apply_event((public.billing_record_event('razorpay', 's1', 't', '{}') ->> 'id')::bigint,
  '{"action":"payment_completed","user_id":"a8000000-0000-0000-0000-000000000001","price_id":"in_gold_month","subscription_id":"sub_S","payment_id":"pay_S"}');

create temp table sw as select public.billing_record_event('razorpay', 's2', 't', '{}') as stored;
create temp table ev as select jsonb_build_object('action', 'payment_completed', 'user_id', 'a8000000-0000-0000-0000-000000000001',
  'price_id', 'in_gold_exam_pack', 'order_id', 'order_S', 'payment_id', 'pay_T', 'amount_minor', 50000, 'currency', 'INR',
  'switch_from', (select id from public.subscriptions where provider_subscription_id = 'sub_S')) as event;

select is(public.billing_apply_pack_switch((select (stored ->> 'id')::bigint from sw), (select event from ev)) ->> 'result',
  'switched_to_pack', 'the pack payment switches');
select is((select status::text from public.subscriptions where provider_subscription_id = 'sub_S'), 'cancelled', 'the monthly plan is ended');
select is((select status::text from public.subscriptions where provider_subscription_id = 'order_S'), 'active', 'the pack is running');
select is((select plan::text from public.profiles where id = 'a8000000-0000-0000-0000-000000000001'), 'gold', 'still Gold, now from the pack');
select is((select sum(remaining) from public.credit_buckets where user_id = 'a8000000-0000-0000-0000-000000000001' and source = 'exam_pack'), 300::bigint, 'with the pack''s 300 credits');

select is(public.billing_apply_pack_switch((select (stored ->> 'id')::bigint from sw), (select event from ev)) ->> 'result',
  'already_processed', 'a redelivery changes nothing');
select ok(not has_function_privilege('authenticated', 'public.billing_apply_pack_switch(bigint, jsonb)', 'execute'),
  'students can''t call it');

select * from finish();
rollback;
