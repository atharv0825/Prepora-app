-- M11.5-B1: referrals (20261227090100_referrals.sql).
begin;
select plan(22);

-- Fixed rules for the test (the defaults may change).
update public.referral_program set enabled = true, referrer_credits = 20, invitee_credits = 10, credit_days = 90, monthly_cap = 2;

insert into auth.users (id, email, created_at) values
  ('af000000-0000-0000-0000-000000000001', 'asha.k+prep@gmail.com', now() - interval '30 days'), -- referrer
  ('af000000-0000-0000-0000-000000000002', 'friend@prepora.test', now()),                         -- friend
  ('af000000-0000-0000-0000-000000000003', 'ashak@googlemail.com', now()),                        -- same mailbox as the referrer
  ('af000000-0000-0000-0000-000000000004', 'old@prepora.test', now() - interval '3 days'),        -- not a new account
  ('af000000-0000-0000-0000-000000000005', 'friend2@prepora.test', now()),
  ('af000000-0000-0000-0000-000000000006', 'friend3@prepora.test', now());
insert into public.profiles (id) select id from auth.users where id::text like 'af000000-%' on conflict (id) do nothing;

create function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.referral_credits(p uuid) returns integer language sql as
  $$ select coalesce(sum(granted), 0)::int from public.credit_buckets where user_id = p and source = 'referral' $$;

select is(public.normalized_email('A.Sha.K+prep@GMAIL.com'), 'ashak@gmail.com', 'Gmail: dots and +tags ignored');
select is(public.normalized_email('x+y@prepora.test'), 'x@prepora.test', 'other domains: +tags ignored, dots kept');

-- The referrer's code.
select pg_temp.as_user('af000000-0000-0000-0000-000000000001');
set local role authenticated;
create temp table me on commit drop as select public.get_my_referral() as r;
grant select on me to authenticated;
select ok((select r ->> 'code' ~ '^[A-HJ-NP-Z2-9]{8}$' from me), 'a code of 8 readable characters is made');
select is(public.get_my_referral() ->> 'code', (select r ->> 'code' from me), 'the same code next time');
select is((select r ->> 'referrer_credits' from me), '20', 'the rules come with it');
select is(public.claim_referral((select r ->> 'code' from me)) ->> 'status', 'self', 'own code: refused');
reset role;
create temp table code on commit drop as select r ->> 'code' as c from me;
grant select on code to authenticated;

-- A friend signs up with it.
select pg_temp.as_user('af000000-0000-0000-0000-000000000002');
set local role authenticated;
select is(public.claim_referral(lower((select c from code))) ->> 'status', 'pending', 'a new friend is recorded (code case doesn''t matter)');
select is(public.claim_referral((select c from code)) ->> 'status', 'already', 'only once');
select is(public.claim_referral('ZZZZZZZZ') ->> 'status', 'invalid', 'an unknown code');
select throws_ok($$ select * from public.referrals $$, '42501', null, 'students can''t read referrals directly');
reset role;

-- Not yet: no onboarding, no practice.
select is(public.referral_try_reward('af000000-0000-0000-0000-000000000002'), false, 'nothing before onboarding and a practice');
update public.profiles set test_type = 'academic', target_band = 7 where id = 'af000000-0000-0000-0000-000000000002';
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000002'), 0, 'onboarding alone isn''t enough');

-- The first scored practice: both get credits, once.
insert into public.test_attempts (user_id, module, test_id, raw_score, band) values ('af000000-0000-0000-0000-000000000002', 'reading', gen_random_uuid(), 30, 7);
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000002'), 10, 'the friend gets 10 credits');
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000001'), 20, 'the referrer gets 20');
select ok((select expires_at between now() + interval '89 days' and now() + interval '91 days' from public.credit_buckets
           where user_id = 'af000000-0000-0000-0000-000000000002' and source = 'referral'), 'they last 90 days');
insert into public.test_attempts (user_id, module, test_id, raw_score, band) values ('af000000-0000-0000-0000-000000000002', 'reading', gen_random_uuid(), 31, 7);
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000001'), 20, 'a second practice gives nothing more');

-- Abuse checks.
select pg_temp.as_user('af000000-0000-0000-0000-000000000003');
set local role authenticated;
select is(public.claim_referral((select c from code)) ->> 'status', 'blocked', 'the referrer''s own mailbox under another address is blocked');
reset role;
select pg_temp.as_user('af000000-0000-0000-0000-000000000004');
set local role authenticated;
select is(public.claim_referral((select c from code)) ->> 'status', 'not_new', 'an account older than a day can''t be claimed');
reset role;

-- Monthly cap (2 for the test): the 2nd friend is rewarded in full, the 3rd only for the friend.
select pg_temp.as_user('af000000-0000-0000-0000-000000000005');
set local role authenticated;
select public.claim_referral((select c from code));
reset role;
select pg_temp.as_user('af000000-0000-0000-0000-000000000006');
set local role authenticated;
select public.claim_referral((select c from code));
reset role;
update public.profiles set test_type = 'general', target_band = 6 where id in ('af000000-0000-0000-0000-000000000005', 'af000000-0000-0000-0000-000000000006');
insert into public.test_attempts (user_id, module, test_id, raw_score, band) values ('af000000-0000-0000-0000-000000000005', 'listening', gen_random_uuid(), 30, 7);
insert into public.test_attempts (user_id, module, test_id, raw_score, band) values ('af000000-0000-0000-0000-000000000006', 'listening', gen_random_uuid(), 30, 7);
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000001'), 40, 'the referrer: 20 + 20, then the cap');
select is(pg_temp.referral_credits('af000000-0000-0000-0000-000000000006'), 10, 'the friend over the cap still gets theirs');
select is((select capped from public.referrals where invitee_id = 'af000000-0000-0000-0000-000000000006'), true, 'and it''s marked capped');

select pg_temp.as_user('af000000-0000-0000-0000-000000000001');
set local role authenticated;
select is((select (r ->> 'credits_earned')::int from (select public.get_my_referral() as r) x), 40, 'the referrer sees 40 credits earned');
reset role;

select * from finish();
rollback;
