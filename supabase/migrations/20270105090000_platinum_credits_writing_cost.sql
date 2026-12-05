-- Pricing review (2027-01): more Speaking for Platinum, cheaper Writing, profitable in the worst case.
--
--   * Platinum: 260 AI credits a month (was 220); the 3-month exam pack 780 (was 660), in every
--     region. Worst case (all credits on the live voice examiner at ~₹2.90 a minute: 120 included
--     minutes, then extra minutes at twice the rate) costs ~₹460 a month against ~₹467–493 net.
--   * Writing Task 1 and Task 2: 1 credit each (was 4). DeepSeek costs ~₹0.50 an essay; the lowest
--     a credit earns is ~₹1.80 (Platinum), so each essay still makes ~₹1 or more.

update public.plans
set limits = jsonb_set(limits, '{monthly_credits}', '260')
where id = 'platinum';

update public.prices
set credits = 780
where kind = 'exam_pack' and plan_id = 'platinum' and credits = 660;

update public.credit_costs
set credits = 1
where action_key in ('writing_t1', 'writing_t2');
