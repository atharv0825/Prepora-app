-- Which plan opens a Reading or Listening test, by its number.
--
-- Before: each test's plan (min_plan) was picked by hand in the admin. Now the test's number
-- decides, with limits per module that admins set once:
--
--   test_access_rules   one row per module (reading, listening):
--                         free_tests   Free opens tests 1..free_tests        (default 2)
--                         gold_tests   Gold opens tests 1..gold_tests        (default 30; null = all)
--                         Platinum opens every test.
--   Reading is numbered per type, so "test 3" is Academic Test 3 or General Training Test 3.
--
-- The hand-picked plan stays, as an exception for one test ("bonus": test 40 open to Free, or
-- test 1 for Gold only): the new column plan_override. null = follow the number.
--
-- min_plan stays the plan that opens the test, kept up to date here, so everything that reads
-- it (RLS, the test RPCs, grade-test, study plans, the student pages) is unchanged. It's no
-- longer written by hand:
--   * insert                               → plan_override, else the number (min_plan sent is ignored);
--   * update that sets plan_override        → plan_override (null: the number);
--   * update that sets min_plan directly    → kept, as the override;
--   * a new number (Reading type changed) or new limits → the number again.
--
-- Existing tests: hand-picked plans are cleared, so every test follows its number from now on.

-- ── Limits ──────────────────────────────────────────────────────────────────────────────────────
create table public.test_access_rules (
  module text primary key check (module in ('reading', 'listening')),
  free_tests integer not null default 2 check (free_tests between 0 and 10000),
  gold_tests integer default 30 check (gold_tests between 0 and 10000),
  updated_at timestamptz not null default now(),
  check (gold_tests is null or gold_tests >= free_tests)
);
insert into public.test_access_rules (module) values ('reading'), ('listening');

comment on table public.test_access_rules is
  'Per module: Free opens tests 1..free_tests, Gold 1..gold_tests (null = all), Platinum all. Changed with admin_set_test_access().';

alter table public.test_access_rules enable row level security;
revoke all on table public.test_access_rules from anon, authenticated;
grant select on table public.test_access_rules to authenticated;
create policy "staff read test access rules" on public.test_access_rules
  for select to authenticated using ((select public.is_staff()));

-- The plan that opens test number p_no of a module, by the limits. Internal: called by the
-- trigger and admin_set_test_access (both run as the owner), not by students.
create function public.plan_for_test_no(p_module text, p_no integer)
returns public.plan_tier
language sql
stable
set search_path = ''
as $$
  select case
    when p_no <= r.free_tests then 'free'::public.plan_tier
    when r.gold_tests is null or p_no <= r.gold_tests then 'gold'::public.plan_tier
    else 'platinum'::public.plan_tier
  end
  from public.test_access_rules r
  where r.module = p_module;
$$;

revoke all on function public.plan_for_test_no(text, integer) from public, anon, authenticated;

-- ── The override, and min_plan kept from it ─────────────────────────────────────────────────────
alter table public.reading_tests add column plan_override public.plan_tier;
alter table public.listening_tests add column plan_override public.plan_tier;
comment on column public.reading_tests.plan_override is
  'A plan set by hand for this test (a bonus or an exception); null = by its number (test_access_rules).';
comment on column public.listening_tests.plan_override is
  'A plan set by hand for this test (a bonus or an exception); null = by its number (test_access_rules).';

comment on column public.reading_tests.min_plan is
  'The lowest plan that opens the test: plan_override, else by test_no (test_access_rules). Kept by trigger.';
comment on column public.listening_tests.min_plan is
  'The lowest plan that opens the test: plan_override, else by test_no (test_access_rules). Kept by trigger.';

-- Runs after the numbering trigger (*_number < *_plan), so test_no is final here.
create function public.tests_before_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_module text := case tg_table_name when 'reading_tests' then 'reading' else 'listening' end;
begin
  if tg_op = 'INSERT' then
    null; -- plan_override, else the number
  elsif new.plan_override is distinct from old.plan_override then
    null; -- the override itself changed: it wins
  elsif new.min_plan is distinct from old.min_plan then
    new.plan_override := new.min_plan; -- min_plan set by hand: keep it
  end if;
  new.min_plan := coalesce(new.plan_override, public.plan_for_test_no(v_module, new.test_no));
  return new;
end;
$$;

revoke all on function public.tests_before_plan() from public, anon, authenticated;

create trigger reading_tests_plan
before insert or update on public.reading_tests
for each row execute function public.tests_before_plan();

create trigger listening_tests_plan
before insert or update on public.listening_tests
for each row execute function public.tests_before_plan();

-- Every existing test follows its number from now on (plan_override is already null; the
-- trigger works out min_plan).
update public.reading_tests set test_no = test_no
where min_plan is distinct from public.plan_for_test_no('reading', test_no);
update public.listening_tests set test_no = test_no
where min_plan is distinct from public.plan_for_test_no('listening', test_no);

-- ── Admin: change the limits ────────────────────────────────────────────────────────────────────
-- Then re-works min_plan for every test of the module that follows its number.
create function public.admin_set_test_access(p_module text, p_free_tests integer, p_gold_tests integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  select to_jsonb(r) - 'updated_at' into v_before from public.test_access_rules r where module = p_module;
  if v_before is null then raise exception 'unknown module %', p_module using errcode = '22023'; end if;
  update public.test_access_rules
  set free_tests = p_free_tests, gold_tests = p_gold_tests, updated_at = now()
  where module = p_module;
  -- No column changes: the trigger works min_plan out again (overrides are left alone).
  if p_module = 'reading' then
    update public.reading_tests set test_no = test_no
    where plan_override is null and min_plan is distinct from public.plan_for_test_no('reading', test_no);
  else
    update public.listening_tests set test_no = test_no
    where plan_override is null and min_plan is distinct from public.plan_for_test_no('listening', test_no);
  end if;
  perform public.write_audit('test_access.update', 'test_access_rules', p_module,
    public.jsonb_changes(v_before, (select to_jsonb(r) - 'updated_at' from public.test_access_rules r where module = p_module)));
end;
$$;

comment on function public.admin_set_test_access(text, integer, integer) is
  'Admins: Free opens tests 1..p_free_tests, Gold 1..p_gold_tests (null = all) of a module. Audited.';
revoke all on function public.admin_set_test_access(text, integer, integer) from public, anon;
grant execute on function public.admin_set_test_access(text, integer, integer) to authenticated;
