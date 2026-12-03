-- M11.5-B2 / A1: promo codes and the admin side of referrals (20261227090200_promo_codes.sql).
begin;
select plan(24);

insert into auth.users (id, email, created_at) values
  ('b5000000-0000-0000-0000-000000000001', 'promo-admin@prepora.test', now() - interval '60 days'),
  ('b5000000-0000-0000-0000-000000000002', 'promo-student@prepora.test', now() - interval '10 days'),
  ('b5000000-0000-0000-0000-000000000003', 'promo-np@prepora.test', now() - interval '10 days'),
  ('b5000000-0000-0000-0000-000000000004', 'ref-friend@prepora.test', now());
insert into public.profiles (id, role, country_code) values
  ('b5000000-0000-0000-0000-000000000001', 'admin', 'IN'),
  ('b5000000-0000-0000-0000-000000000002', 'user', 'IN'),
  ('b5000000-0000-0000-0000-000000000003', 'user', 'NP'),
  ('b5000000-0000-0000-0000-000000000004', 'user', 'IN')
on conflict (id) do update set role = excluded.role, country_code = excluded.country_code;

create function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.promo_credits(p uuid) returns integer language sql as
  $$ select coalesce(sum(granted), 0)::int from public.credit_buckets where user_id = p and source = 'promo' $$;

-- ── Admin creates codes ─────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('b5000000-0000-0000-0000-000000000002');
set local role authenticated;
select throws_ok($$ select public.admin_save_promo_code('{"code": "HACK", "kind": "credits", "credits": 999, "credit_days": 30}') $$, '42501', null, 'students can''t create codes');
select throws_ok($$ select public.admin_list_promo_codes() $$, '42501', null, 'or list them');
select throws_ok($$ select * from public.promo_codes $$, '42501', null, 'or read the table');
reset role;

select pg_temp.as_user('b5000000-0000-0000-0000-000000000001');
set local role authenticated;
create temp table ids on commit drop as select
  public.admin_save_promo_code('{"code": "welcome25", "description": "Launch", "kind": "credits", "credits": 25, "credit_days": 30, "max_uses": 2}') as welcome,
  public.admin_save_promo_code('{"code": "INDIAONLY", "kind": "credits", "credits": 5, "credit_days": 30, "countries": ["in"]}') as india,
  public.admin_save_promo_code('{"code": "OLD", "kind": "credits", "credits": 5, "credit_days": 30, "ends_at": "2020-01-01T00:00:00Z"}') as old,
  public.admin_save_promo_code('{"code": "SOON", "kind": "credits", "credits": 5, "credit_days": 30, "starts_at": "2999-01-01T00:00:00Z"}') as soon,
  public.admin_save_promo_code('{"code": "TENOFF", "kind": "percent", "percent_off": 10}') as tenoff;
grant select on ids to authenticated;
select throws_ok($$ select public.admin_save_promo_code('{"code": "BAD", "kind": "percent", "credits": 5}') $$, '23514', null, 'a code must match its kind');
reset role;
select is((select code from public.promo_codes where id = (select welcome from ids)), 'WELCOME25', 'codes are stored in upper case');
select ok(exists (select 1 from public.audit_log where action = 'promo_code.create' and entity_id = (select welcome from ids)::text), 'creating is audited');

-- ── A student redeems ───────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('b5000000-0000-0000-0000-000000000002');
set local role authenticated;
select is(public.redeem_promo_code(' welcome25 ') ->> 'status', 'redeemed', 'a credits code is redeemed (case and spaces don''t matter)');
select is(public.redeem_promo_code('WELCOME25') ->> 'status', 'already_used', 'once per student');
select is(public.redeem_promo_code('NOPE') ->> 'status', 'invalid', 'an unknown code');
select is(public.redeem_promo_code('OLD') ->> 'status', 'expired', 'an ended code');
select is(public.redeem_promo_code('SOON') ->> 'status', 'not_started', 'a code before its start');
select is(public.redeem_promo_code('TENOFF') ->> 'status', 'checkout_only', 'a discount code is for checkout');
select is(public.redeem_promo_code('INDIAONLY') ->> 'status', 'redeemed', 'a country code works in that country');
reset role;
select is(pg_temp.promo_credits('b5000000-0000-0000-0000-000000000002'), 30, 'the student got 25 + 5 promo credits');
select ok((select bool_and(expires_at between now() + interval '29 days' and now() + interval '31 days') from public.credit_buckets
           where user_id = 'b5000000-0000-0000-0000-000000000002' and source = 'promo'), 'that last the code''s 30 days');

select pg_temp.as_user('b5000000-0000-0000-0000-000000000003');
set local role authenticated;
select is(public.redeem_promo_code('INDIAONLY') ->> 'status', 'not_in_country', 'not in another country');
select is(public.redeem_promo_code('WELCOME25') ->> 'status', 'redeemed', 'the 2nd use of a 2-use code');
reset role;
select pg_temp.as_user('b5000000-0000-0000-0000-000000000004');
set local role authenticated;
select is(public.redeem_promo_code('WELCOME25') ->> 'status', 'used_up', 'the 3rd is refused: used up');
reset role;

-- Pausing stops it; the list shows uses.
select pg_temp.as_user('b5000000-0000-0000-0000-000000000001');
set local role authenticated;
select public.admin_set_promo_active((select india from ids), false);
select is((select (x ->> 'uses')::int from jsonb_array_elements(public.admin_list_promo_codes()) x where x ->> 'code' = 'WELCOME25'), 2, 'the list shows 2 uses');
select throws_ok($$ select public.admin_save_promo_code(jsonb_build_object('id', (select welcome from ids), 'code', 'RENAMED', 'kind', 'credits', 'credits', 25, 'credit_days', 30)) $$,
  '22023', null, 'a used code can''t be renamed');
reset role;
select pg_temp.as_user('b5000000-0000-0000-0000-000000000004');
set local role authenticated;
select is(public.redeem_promo_code('INDIAONLY') ->> 'status', 'paused', 'a paused code is refused');
reset role;

-- ── Admin: referral reversal ────────────────────────────────────────────────────────────────────
update public.referral_program set enabled = true, referrer_credits = 20, invitee_credits = 10, credit_days = 90, monthly_cap = 10;
select pg_temp.as_user('b5000000-0000-0000-0000-000000000002');
set local role authenticated;
create temp table code on commit drop as select public.get_my_referral() ->> 'code' as c;
grant select on code to authenticated;
reset role;
select pg_temp.as_user('b5000000-0000-0000-0000-000000000004');
set local role authenticated;
select public.claim_referral((select c from code));
reset role;
update public.profiles set test_type = 'academic', target_band = 7 where id = 'b5000000-0000-0000-0000-000000000004';
insert into public.test_attempts (user_id, module, test_id, raw_score, band) values ('b5000000-0000-0000-0000-000000000004', 'reading', gen_random_uuid(), 30, 7);

create temp table ref on commit drop as select id from public.referrals where invitee_id = 'b5000000-0000-0000-0000-000000000004';
grant select on ref to authenticated;
select pg_temp.as_user('b5000000-0000-0000-0000-000000000001');
set local role authenticated;
select is((select x ->> 'invitee_email' from jsonb_array_elements(public.admin_list_referrals(10)) x where x ->> 'invitee_id' = 'b5000000-0000-0000-0000-000000000004'),
  'ref-friend@prepora.test', 'admins see referrals with both emails');
select is((public.admin_reverse_referral((select id from ref), 'Same household, test') ->> 'credits_taken_back')::int,
  30, 'reversing takes back the unspent 20 + 10');
reset role;
select is((select status from public.referrals where invitee_id = 'b5000000-0000-0000-0000-000000000004'), 'reversed', 'the referral is marked reversed');

select * from finish();
rollback;
