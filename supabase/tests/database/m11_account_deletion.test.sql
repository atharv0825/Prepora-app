-- M11-B1: account deletion and data export (20261222090000_account_deletion_export.sql):
-- scrub_personal_data, export_my_data, account_delete_prepare, and what deleting the auth user
-- removes and what it keeps (anonymised payment records).
begin;
select plan(27);

insert into auth.users (id, email) values
  ('e1000000-0000-0000-0000-000000000001', 'leaver@prepora.test'),
  ('e1000000-0000-0000-0000-000000000002', 'stayer@prepora.test');
insert into public.profiles (id, full_name) values
  ('e1000000-0000-0000-0000-000000000001', 'Lee Leaver'),
  ('e1000000-0000-0000-0000-000000000002', 'Sam Stayer')
on conflict (id) do update set full_name = excluded.full_name;

insert into public.test_attempts (user_id, module, test_id, raw_score, band) values
  ('e1000000-0000-0000-0000-000000000001', 'reading', gen_random_uuid(), 30, 7.0),
  ('e1000000-0000-0000-0000-000000000002', 'reading', gen_random_uuid(), 25, 6.0);
insert into public.subscriptions (id, user_id, plan_id, kind, price_id, provider, provider_subscription_id, current_period_start, current_period_end, currency, amount_minor) values
  ('e2000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'gold', 'subscription', 'in_gold_month', 'razorpay', 'sub_leaver',
   now() - interval '10 days', now() + interval '20 days', 'INR', 29900);
insert into public.billing_grants (grant_key, user_id, subscription_id, kind, credits, provider, provider_payment_id, amount_minor, currency) values
  ('m11:leaver:1', 'e1000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001', 'period', 100, 'razorpay', 'pay_leaver', 29900, 'INR');
insert into public.billing_checkouts (user_id, provider, ref) values ('e1000000-0000-0000-0000-000000000001', 'razorpay', 'sub_leaver');
insert into public.payment_events (provider, event_id, event_type, payload, user_id, subscription_id) values
  ('razorpay', 'evt_leaver', 'subscription.charged',
   '{"payload": {"payment": {"entity": {"id": "pay_leaver", "amount": 29900, "currency": "INR", "email": "leaver@prepora.test", "contact": "+919999999999", "notes": {"user_id": "e1000000-0000-0000-0000-000000000001"}}}}}',
   'e1000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001');
insert into public.waitlist (email, country_code, user_id) values ('leaver@prepora.test', 'IN', null);

-- ── Privileges ───────────────────────────────────────────────────────────────────────────────
select function_privs_are('public', 'export_my_data', array[]::text[], 'authenticated', array['EXECUTE'], 'students can export their data');
select function_privs_are('public', 'export_my_data', array[]::text[], 'anon', array[]::text[], 'signed-out visitors can''t');
select function_privs_are('public', 'account_delete_prepare', array['uuid'], 'authenticated', array[]::text[], 'students can''t call account_delete_prepare');
select function_privs_are('public', 'account_delete_prepare', array['uuid'], 'service_role', array['EXECUTE'], 'the service role can');
select function_privs_are('public', 'scrub_personal_data', array['jsonb'], 'authenticated', array[]::text[], 'scrub_personal_data is server only');

-- ── scrub_personal_data ──────────────────────────────────────────────────────────────────────
select is(
  public.scrub_personal_data('{"id": "pay_1", "amount": 100, "email": "a@b.c", "customer": {"id": "ctm_1", "name": "A", "address": {"city": "X"}}, "items": [{"price": 5, "Name": "n"}]}'),
  '{"id": "pay_1", "amount": 100, "customer": {"id": "ctm_1"}, "items": [{"price": 5}]}'::jsonb,
  'names, emails and addresses go at any depth, in arrays too; ids and amounts stay');

-- ── Export (as the student) ──────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'e1000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table ex on commit drop as select public.export_my_data() as d;
grant select on ex to authenticated;
select is((select d ->> 'format' from ex), 'prepora-export-v1', 'the export says what it is');
select is((select d -> 'account' ->> 'email' from ex), 'leaver@prepora.test', 'it has the account email');
select is((select d -> 'profile' ->> 'full_name' from ex), 'Lee Leaver', 'and the profile');
select is((select jsonb_array_length(d -> 'reading_and_listening_attempts') from ex), 1, 'only their own attempts');
select is((select jsonb_array_length(d -> 'payments' -> 'purchases') from ex), 1, 'their purchases');
select ok((select d ? 'speaking_responses' and d ? 'writing_submissions' and d ? 'mock_tests' and d -> 'credits' ? 'history' and d -> 'files' ? 'speaking_audio' from ex),
  'every section is there, even when empty');
reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.export_my_data() $$, '42501', null, 'without a signed-in user there''s nothing to export');

-- ── Prepare ──────────────────────────────────────────────────────────────────────────────────
create temp table prep as select public.account_delete_prepare('e1000000-0000-0000-0000-000000000001') as r;
select is((select r ->> 'plans_ended' from prep), '1', 'the running plan is ended');
select is((select r ->> 'payment_events_scrubbed' from prep), '1', 'their webhook is anonymised');
select is((select r ->> 'waitlist_removed' from prep), '1', 'their waitlist entry goes (matched by email)');
select is((select status::text from public.subscriptions where id = 'e2000000-0000-0000-0000-000000000001'), 'cancelled', 'the kept plan no longer looks live');
select ok((select payload::text not like '%leaver@prepora.test%' and payload::text not like '%9999999999%' and payload::text not like '%e1000000%'
  from public.payment_events where event_id = 'evt_leaver'), 'no email, phone or user id left in the webhook');
select is((select payload #>> '{payload,payment,entity,amount}' from public.payment_events where event_id = 'evt_leaver'), '29900', 'the amount stays');
select is(public.account_delete_prepare('e9999999-0000-0000-0000-000000000000') ->> 'status', 'not_found', 'an unknown user is reported, not an error');

-- ── Delete the auth user ─────────────────────────────────────────────────────────────────────
delete from auth.users where id = 'e1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.profiles where id = 'e1000000-0000-0000-0000-000000000001'), 0, 'the profile is gone');
select is((select count(*)::int from public.test_attempts where user_id = 'e1000000-0000-0000-0000-000000000001'), 0, 'their attempts are gone');
select is((select count(*)::int from public.credit_buckets where user_id = 'e1000000-0000-0000-0000-000000000001'), 0, 'their credits are gone');
select is((select user_id from public.subscriptions where id = 'e2000000-0000-0000-0000-000000000001'), null, 'the plan record is kept without the user');
select is((select user_id from public.billing_grants where grant_key = 'm11:leaver:1'), null, 'the purchase is kept without the user…');
select is((select amount_minor from public.billing_grants where grant_key = 'm11:leaver:1'), 29900, '…with its amount');
select is((select count(*)::int from public.test_attempts where user_id = 'e1000000-0000-0000-0000-000000000002'), 1, 'other students are untouched');

select * from finish();
rollback;
