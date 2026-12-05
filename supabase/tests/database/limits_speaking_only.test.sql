-- Limits for Speaking only (20270103090000_limits_speaking_only.sql): the daily credit cap counts
-- and checks Speaking credits only; Writing is bounded by the balance alone.
begin;
select plan(7);

insert into auth.users (id, email) values ('e4000000-0000-0000-0000-000000000001', 'caps@prepora.test');
-- A Free student: 18 credits (8 monthly + 10 welcome), daily cap 8.

select results_eq(
  $$ select k, public.daily_capped_action(k) from unnest(array['speaking_p1', 'speaking_p2', 'speaking_p3', 'premium_voice',
       'premium_voice_extra', 'writing_t1', 'writing_t2', 'ocr']) as k $$,
  $$ values ('speaking_p1', true), ('speaking_p2', true), ('speaking_p3', true), ('premium_voice', true),
            ('premium_voice_extra', true), ('writing_t1', false), ('writing_t2', false), ('ocr', false) $$,
  'the daily cap covers Speaking (parts and the live examiner) only');

-- Writing: 10 × 1 = 10 credits in a day, past the cap of 8, all fine.
select is((select count(*) from generate_series(1, 10) g
           where (public.spend_credits('e4000000-0000-0000-0000-000000000001', 'writing_t2') ->> 'ok')::boolean),
  10::bigint, 'Writing isn''t held back by the daily cap');
select is(public.credits_spent_today('e4000000-0000-0000-0000-000000000001'), 0, '…and doesn''t count toward it');

-- Speaking: 4 + 4 reach the cap of 8 (balance topped back up first, so only the cap can refuse).
update public.credit_buckets set remaining = granted where user_id = 'e4000000-0000-0000-0000-000000000001';
select is(public.spend_credits('e4000000-0000-0000-0000-000000000001', 'speaking_p2') ->> 'spent_today', '4', 'Speaking counts');
select is(public.spend_credits('e4000000-0000-0000-0000-000000000001', 'speaking_p2') ->> 'spent_today', '8', '…up to the cap');
select is(public.spend_credits('e4000000-0000-0000-0000-000000000001', 'speaking_p2') ->> 'code', 'daily_cap_reached',
  'a third Speaking part today is refused');
select is((public.spend_credits('e4000000-0000-0000-0000-000000000001', 'writing_t1') ->> 'ok')::boolean, true,
  'Writing still works after the Speaking cap is reached');

select * from finish();
rollback;
