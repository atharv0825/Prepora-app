-- M3-C2: seeded plans and credit costs match the Implementation Plan §2.5. Run: supabase test db
begin;
select plan(20);

-- Plans
select results_eq(
  $$ select id::text, name from public.plans order by id $$,
  $$ values ('free', 'Free'), ('gold', 'Gold'), ('platinum', 'Platinum') $$,
  'three plans, all named');
select ok((select bool_and(is_active) from public.plans), 'all plans active');

select results_eq(
  $$ select id::text, (limits->>'monthly_credits')::int, (limits->>'welcome_credits')::int, (limits->>'daily_credit_cap')::int
     from public.plans order by id $$,
  $$ values ('free', 8, 10, 8), ('gold', 100, 0, 40), ('platinum', 260, 0, 90) $$,
  'credits: Free 8 + 10 welcome (cap 8), Gold 100 (cap 40), Platinum 260 (cap 90)');

select results_eq(
  $$ select id::text, (limits->>'reading_tests')::int, (limits->>'listening_tests')::int,
            (limits->>'practice_sessions')::int, (limits->>'mock_tests')::int
     from public.plans order by id $$,
  $$ values ('free', 2, 2, 0, 0), ('gold', 30, 30, 0, 2), ('platinum', 50, 50, 0, 4) $$,
  'allowances: reading, listening (Gold 30, Platinum 50), practice sessions 0, mock tests');

select results_eq(
  $$ select id::text, (limits->>'ocr')::bool, (limits->>'premium_voice')::bool, (limits->>'detailed_feedback')::bool
     from public.plans order by id $$,
  $$ values ('free', false, false, false), ('gold', true, false, true), ('platinum', true, true, true) $$,
  'feature flags: OCR Gold+, voice examiner Platinum, detailed feedback Gold+');

select results_eq(
  $$ select id::text, (limits->>'daily_full_tests')::int from public.plans order by id $$,
  $$ values ('free', 0), ('gold', 2), ('platinum', 4) $$,
  'daily full tests per section (M10-C1): Free none (monthly allowances), Gold 2, Platinum 4');
select ok(not exists (select 1 from public.plans where limits ? 'ai_gen'), 'no AI-generation flag (M10-C2)');

select is((select (limits->>'monthly_credits')::int + (limits->>'welcome_credits')::int from public.plans where id = 'free'),
  18, 'a new Free user starts with 18 credits (M3 exit criterion)');

-- Credit costs
select is((select count(*) from public.credit_costs), 8::bigint, 'eight AI actions (the gen_* ones removed in M10-C2; premium_voice_extra added)');
select ok((select bool_and(is_active) from public.credit_costs), 'all actions active');

select results_eq(
  $$ select action_key, credits from public.credit_costs order by action_key $$,
  $$ values ('ocr', 1), ('premium_voice', 20), ('premium_voice_extra', 25), ('speaking_p1', 5), ('speaking_p2', 4), ('speaking_p3', 6),
            ('writing_t1', 1), ('writing_t2', 1) $$,
  'credits per action (§2.5)');

select is((select sum(credits) from public.credit_costs where action_key in ('speaking_p1', 'speaking_p2', 'speaking_p3')),
  15::bigint, 'a full Speaking test (Parts 1–3) costs 15');
select is((select sum(credits) from public.credit_costs where action_key in ('speaking_p1', 'speaking_p2', 'speaking_p3', 'writing_t1', 'writing_t2')),
  17::bigint, 'a full mock test''s AI parts cost 17');

select results_eq(
  $$ select action_key, required_feature from public.credit_costs where required_feature is not null order by action_key $$,
  $$ values ('ocr', 'ocr'), ('premium_voice', 'premium_voice'), ('premium_voice_extra', 'premium_voice') $$,
  'plan-gated actions name their feature flag');
select is((select count(*) from public.credit_costs where required_feature is null), 5::bigint,
  'scoring (speaking parts, writing tasks) is open to every plan');

-- Every required feature is a real flag in plans.limits.
select ok((select bool_and((select limits from public.plans where id = 'free') ? required_feature)
           from public.credit_costs where required_feature is not null), 'required features exist in plans.limits');

-- Plan examples from §2.5 fit the monthly credits.
select ok((select 3 * 15 + 12 * 1 + 7 * 1) <= (select (limits->>'monthly_credits')::int from public.plans where id = 'gold'),
  'Gold example (3 Speaking tests + 12 Writing + 7 OCR) fits 100');
select ok((select 6 * 15 + 6 * 4 + 18 * 1 + 2 * 15 + 2 * 2) <= (select (limits->>'monthly_credits')::int from public.plans where id = 'platinum'),
  'Platinum example fits 260');

-- Budget sanity (§2.6): estimated cost per credit stays within the $0.01 budget. The live voice
-- examiner is charged by time (credits = a hold, see 20261221090000_live_voice_by_time.sql) and is
-- knowingly above it (about $0.13 for a 12-minute test that keeps 6 credits), so it's left out.
select ok((select bool_and(est_cost_usd / credits <= 0.01) from public.credit_costs
           where est_cost_usd is not null and credits > 0 and action_key <> 'premium_voice'),
  'every estimated cost is within US$0.01 per credit (the voice examiner by time aside)');

-- Re-running the seed changes nothing (on conflict do nothing).
update public.plans set name = 'Gold (tuned)' where id = 'gold';
insert into public.plans (id, name, limits) select id, 'Gold', limits from public.plans where id = 'gold'
on conflict (id) do nothing;
select is((select name from public.plans where id = 'gold'), 'Gold (tuned)', 're-seeding keeps an admin''s changes');

select * from finish();
rollback;
