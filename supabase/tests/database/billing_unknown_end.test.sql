-- The end of a subscription that was never recorded is noted, not an error.
-- Run: supabase test db
begin;
select plan(3);

insert into auth.users (id, email) values ('aa000000-0000-0000-0000-000000000001', 'unknown-end@prepora.test');

create temp table ev as select (public.billing_record_event('razorpay', 'unk1', 'subscription.cancelled', '{}') ->> 'id')::bigint as id;

select is(public.billing_apply_event((select id from ev),
    '{"action":"subscription_ended","user_id":"aa000000-0000-0000-0000-000000000001","subscription_id":"sub_NEVER","price_id":"in_platinum_month"}') ->> 'result',
  'unknown_subscription', 'no error');
select ok((select processed_at is not null and error = 'end of an unknown subscription' from public.payment_events where id = (select id from ev)),
  'stored as processed, with a note');
select is((select count(*) from public.subscriptions where user_id = 'aa000000-0000-0000-0000-000000000001'), 0::bigint, 'nothing is created');

select * from finish();
rollback;
