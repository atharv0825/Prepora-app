-- M11.5-B3: discount codes at checkout (20261228090000_promo_checkout.sql).
-- One-time purchases only; below the provider minimum the purchase is granted free.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('bd000000-0000-0000-0000-000000000001', 'disc-a@prepora.test'),
  ('bd000000-0000-0000-0000-000000000002', 'disc-b@prepora.test'),
  ('bd000000-0000-0000-0000-000000000003', 'disc-c@prepora.test');
insert into public.profiles (id, country_code) values
  ('bd000000-0000-0000-0000-000000000001', 'IN'),
  ('bd000000-0000-0000-0000-000000000002', 'IN'),
  ('bd000000-0000-0000-0000-000000000003', 'IN')
on conflict (id) do update set country_code = excluded.country_code;

-- Prices for the test (independent of the seeded catalogue).
-- Inactive, so they don't clash with the catalogue's one active offer per product.
insert into public.prices (id, kind, plan_id, region, period, provider, currency, amount_minor, credits, is_active) values
  ('t_disc_pack', 'exam_pack', 'gold', 'IN', 'quarter', 'razorpay', 'INR', 80000, 300, false),
  ('t_disc_topup', 'topup', null, 'IN', null, 'razorpay', 'INR', 20000, 150, false),
  ('t_disc_month', 'subscription', 'gold', 'IN', 'month', 'razorpay', 'INR', 30000, null, false)
on conflict (id) do nothing;
insert into public.promo_codes (code, kind, percent_off, max_uses) values ('T-TEN', 'percent', 10, 2);
insert into public.promo_codes (code, kind, amount_off_minor, currency) values ('T-FIFTY', 'fixed', 5000, 'INR');
insert into public.promo_codes (code, kind, amount_off_minor, currency) values ('T-USD', 'fixed', 500, 'USD');
insert into public.promo_codes (code, kind, percent_off, product_kinds) values ('T-TOPUPS', 'percent', 20, array['topup']);
insert into public.promo_codes (code, kind, percent_off) values ('T-FREE', 'percent', 100);
insert into public.promo_codes (code, kind, credits, credit_days) values ('T-CRED', 'credits', 5, 30);

create function pg_temp.q(p_code text, p_price text, p_user uuid default 'bd000000-0000-0000-0000-000000000001') returns jsonb language sql as
  $$ select public.promo_quote(p_user, p_code, p_price) $$;

-- ── Quotes ──────────────────────────────────────────────────────────────────────────────────────
select is(pg_temp.q('t-ten', 't_disc_pack') ->> 'final_minor', '72000', '10% off ₹800 = ₹720');
select is(pg_temp.q('T-FIFTY', 't_disc_topup') ->> 'discount_minor', '5000', '₹50 off');
select is(pg_temp.q('T-TEN', 't_disc_month') ->> 'status', 'not_for_product', 'never on a monthly plan');
select is(pg_temp.q('T-USD', 't_disc_pack') ->> 'status', 'not_for_product', 'a fixed code in another currency');
select is(pg_temp.q('T-TOPUPS', 't_disc_pack') ->> 'status', 'not_for_product', 'a top-ups-only code on an exam pack');
select is(pg_temp.q('T-CRED', 't_disc_pack') ->> 'status', 'credits_code', 'a credits code isn''t a discount');
select is(pg_temp.q('NOPE', 't_disc_pack') ->> 'status', 'invalid', 'an unknown code');
select is(pg_temp.q('T-FREE', 't_disc_pack') ->> 'free', 'true', '100% off is below the ₹1 minimum: free');
select is(public.provider_minimum_minor('usd'), 70, 'Paddle-side minimum');

-- Students quote for themselves only, without the internal id.
select set_config('request.jwt.claims', json_build_object('sub', 'bd000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select ok((select public.quote_promo_code('T-TEN', 't_disc_pack') ? 'promo_id') is false, 'the student''s quote hides the promo id');
select throws_ok($$ select public.promo_reserve('bd000000-0000-0000-0000-000000000001', 'T-TEN', 't_disc_pack') $$, '42501', null, 'students can''t reserve directly');
reset role;

-- ── Reserve → paid ──────────────────────────────────────────────────────────────────────────────
create temp table res on commit drop as select public.promo_reserve('bd000000-0000-0000-0000-000000000001', 'T-TEN', 't_disc_pack') as r;
select ok((select r ? 'redemption_id' from res), 'a paid discount holds one use');
select is(pg_temp.q('T-TEN', 't_disc_pack') ->> 'status', 'already_used', 'the hold counts for that student at once');
select public.promo_set_order((select (r ->> 'redemption_id')::uuid from res), 'order_T1');
select is(public.promo_mark_paid((select (r ->> 'redemption_id')::uuid from res), 'bd000000-0000-0000-0000-000000000001', 72000, 'INR', 'pay_T1'), true, 'the webhook marks it paid');
select results_eq($$ select status, amount_saved_minor, order_ref from public.promo_redemptions where id = (select (r ->> 'redemption_id')::uuid from res) $$,
  $$ values ('paid'::text, 8000, 'order_T1'::text) $$, 'paid, ₹80 saved, the order kept');
select is(public.promo_mark_paid((select (r ->> 'redemption_id')::uuid from res), 'bd000000-0000-0000-0000-000000000001', 72000, 'INR', 'pay_T1'), false, 'only once');

-- An unpaid hold stops counting after an hour.
select public.promo_reserve('bd000000-0000-0000-0000-000000000002', 'T-TEN', 't_disc_pack');
select is(pg_temp.q('T-TEN', 't_disc_pack', 'bd000000-0000-0000-0000-000000000003') ->> 'status', 'used_up', 'max 2 uses: a paid one and a fresh hold use it up');
update public.promo_redemptions set created_at = now() - interval '2 hours' where user_id = 'bd000000-0000-0000-0000-000000000002';
select is(pg_temp.q('T-TEN', 't_disc_pack', 'bd000000-0000-0000-0000-000000000003') ->> 'status', 'ok', 'an hour-old unpaid hold frees the use again');

-- ── Free ────────────────────────────────────────────────────────────────────────────────────────
select is(public.promo_grant_free('bd000000-0000-0000-0000-000000000003', 'T-FREE', 't_disc_pack') ->> 'status', 'granted', 'a 100% exam pack is granted');
select results_eq(
  $$ select s.kind::text, s.provider::text, s.amount_minor, (select plan::text from public.profiles where id = 'bd000000-0000-0000-0000-000000000003'),
            (select sum(granted)::int from public.credit_buckets where user_id = 'bd000000-0000-0000-0000-000000000003' and source = 'exam_pack')
     from public.subscriptions s where s.user_id = 'bd000000-0000-0000-0000-000000000003' $$,
  $$ values ('exam_pack', 'manual', 0, 'gold', 300) $$,
  'a manual Gold exam pack at ₹0 with its 300 credits, and the profile on Gold');

select * from finish();
rollback;
