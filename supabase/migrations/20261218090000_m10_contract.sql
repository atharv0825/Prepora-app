-- M10-C1 / M10-C2 contract (plan.md, M10 rewritten 2026-11-30).
--
-- Paid plans now differ by how many NEW full practice tests a student can start each day, per
-- section: Gold 2, Platinum 4 (Free keeps its monthly allowance). Platinum also gets the live AI
-- voice examiner (the existing premium_voice flag and credit action). There is no AI-generated
-- content any more: the ai_gen flag and the gen_* credit actions go, and every test's source
-- must be 'admin'.
--
--   1. plans.limits: + daily_full_tests (count), − ai_gen (flag)
--   2. credit_costs: gen_* actions removed; premium_voice relabelled for the live examiner
--   3. content source locked to 'admin' on the four content tables
--   4. daily_test_usage: per user, local day and section, how many full tests were started
--   5. mock_tests: one row per full mock test (Listening → Reading → Writing → Speaking)

-- ── 1. plans.limits ─────────────────────────────────────────────────────────────────────────
-- daily_full_tests: new full tests a student may start per day in EACH section, counted in the
-- student's time zone (M10-B1). 0 = the plan has no daily allowance and uses the monthly
-- reading_tests / listening_tests / practice_sessions allowances instead (Free).
create or replace function public.plan_limits_valid(p_limits jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_limits) = 'object'
    -- counts
    and (
      select bool_and(coalesce(jsonb_typeof(p_limits -> k) = 'number' and (p_limits ->> k) ~ '^[0-9]+$', false))
      from unnest(array['monthly_credits', 'welcome_credits', 'daily_credit_cap', 'reading_tests',
                        'listening_tests', 'practice_sessions', 'mock_tests', 'daily_full_tests']) as k
    )
    -- feature flags
    and (
      select bool_and(coalesce(jsonb_typeof(p_limits -> k) = 'boolean', false))
      from unnest(array['ocr', 'premium_voice', 'detailed_feedback']) as k
    )
    -- nothing else
    and not exists (
      select 1 from jsonb_object_keys(p_limits) as k
      where k not in ('monthly_credits', 'welcome_credits', 'daily_credit_cap', 'reading_tests',
                      'listening_tests', 'practice_sessions', 'mock_tests', 'daily_full_tests',
                      'ocr', 'premium_voice', 'detailed_feedback')
    );
$$;

comment on function public.plan_limits_valid(jsonb) is
  'Contract for plans.limits (M3-C1, M10-C1): counts monthly_credits, welcome_credits, daily_credit_cap, '
  'reading_tests, listening_tests, practice_sessions, mock_tests, daily_full_tests (ints ≥ 0); flags ocr, '
  'premium_voice, detailed_feedback (booleans); no other keys.';

revoke all on function public.plan_limits_valid(jsonb) from public, anon, authenticated;

-- Existing rows keep every value an admin may have tuned; only the two keys change.
update public.plans
set limits = (limits - 'ai_gen')
  || jsonb_build_object('daily_full_tests', case id when 'gold' then 2 when 'platinum' then 4 else 0 end);

-- ── 2. credit_costs ─────────────────────────────────────────────────────────────────────────
-- No generate-content function was ever built, so nothing should reference these rows; any that
-- are referenced (ledger / ai_usage history) are kept but switched off.
delete from public.credit_costs c
where c.action_key in ('gen_cue_card', 'gen_writing_prompt', 'gen_reading_passage')
  and not exists (select 1 from public.credit_ledger l where l.action_key = c.action_key)
  and not exists (select 1 from public.ai_usage u where u.action_key = c.action_key);

update public.credit_costs
set is_active = false, required_feature = null
where action_key in ('gen_cue_card', 'gen_writing_prompt', 'gen_reading_passage');

alter table public.credit_costs drop constraint credit_costs_required_feature_check;
alter table public.credit_costs add constraint credit_costs_required_feature_check
  check (required_feature in ('ocr', 'premium_voice'));

comment on column public.credit_costs.required_feature is
  'plans.limits flag the action needs (ocr, premium_voice); null = all plans.';

-- One full Speaking test with the live AI voice examiner (M10-B3), Platinum only.
update public.credit_costs
set label = 'Live AI voice examiner for one Speaking test', model = 'gemini-live'
where action_key = 'premium_voice';

-- ── 3. Content is always written by us ──────────────────────────────────────────────────────
-- The enum keeps its 'ai' value (Postgres can't drop one cheaply); these checks refuse it.
alter table public.reading_tests add constraint reading_tests_source_admin check (source = 'admin');
alter table public.listening_tests add constraint listening_tests_source_admin check (source = 'admin');
alter table public.writing_tasks add constraint writing_tasks_source_admin check (source = 'admin');
alter table public.speaking_topics add constraint speaking_topics_source_admin check (source = 'admin');

comment on type public.content_source is
  'Who made the content. Always admin (M10-C2: no AI-generated content); ai is refused by a check on each table.';

-- ── 4. daily_test_usage ─────────────────────────────────────────────────────────────────────
create type public.practice_module as enum ('reading', 'listening', 'writing', 'speaking');

create table public.daily_test_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The student's local date (profiles.timezone, else UTC) when the tests were started.
  day date not null,
  module public.practice_module not null,
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day, module)
);

comment on table public.daily_test_usage is
  'Full practice tests started per student, local day and section (M10-C1), counted against '
  'plans.limits.daily_full_tests by use_daily_test (M10-B1). Users read their own; service role writes.';

create trigger daily_test_usage_touch
before update on public.daily_test_usage
for each row execute function public.touch_updated_at();

alter table public.daily_test_usage enable row level security;
revoke all on table public.daily_test_usage from anon, authenticated;
grant select on table public.daily_test_usage to authenticated;

create policy "daily_test_usage: read own"
on public.daily_test_usage for select to authenticated using ((select auth.uid()) = user_id);

-- ── 5. mock_tests ───────────────────────────────────────────────────────────────────────────
-- The stage is DERIVED from which module bands are filled in (as for Speaking sessions):
-- listening → reading → writing → speaking → finished (packages/shared/src/ielts/mock-test.ts).
create type public.mock_test_status as enum ('in_progress', 'completed', 'abandoned');

create table public.mock_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  test_type public.ielts_test_type not null,
  status public.mock_test_status not null default 'in_progress',
  listening_attempt_id uuid references public.test_attempts (id) on delete set null,
  reading_attempt_id uuid references public.test_attempts (id) on delete set null,
  writing_t1_submission_id uuid references public.writing_submissions (id) on delete set null,
  writing_t2_submission_id uuid references public.writing_submissions (id) on delete set null,
  speaking_session_id uuid references public.speaking_sessions (id) on delete set null,
  listening_band numeric(2, 1) check (listening_band between 0 and 9 and listening_band * 2 = trunc(listening_band * 2)),
  reading_band numeric(2, 1) check (reading_band between 0 and 9 and reading_band * 2 = trunc(reading_band * 2)),
  writing_band numeric(2, 1) check (writing_band between 0 and 9 and writing_band * 2 = trunc(writing_band * 2)),
  speaking_band numeric(2, 1) check (speaking_band between 0 and 9 and speaking_band * 2 = trunc(speaking_band * 2)),
  -- IELTS-rounded average of the four module bands.
  overall_band numeric(2, 1) check (overall_band between 0 and 9 and overall_band * 2 = trunc(overall_band * 2)),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Modules are done in order, so a band is only there when every earlier one is.
  check (reading_band is null or listening_band is not null),
  check (writing_band is null or reading_band is not null),
  check (speaking_band is null or writing_band is not null),
  check (
    (status = 'completed') = (speaking_band is not null and overall_band is not null and finished_at is not null)
  ),
  check (status <> 'in_progress' or finished_at is null)
);

comment on table public.mock_tests is
  'Full mock tests (M10-C1): Listening → Reading → Writing → Speaking, then the overall band. '
  'Users read their own; service role writes (M10-B4).';

create index mock_tests_user_started on public.mock_tests (user_id, started_at desc);
-- At most one mock test in progress per student.
create unique index mock_tests_one_open on public.mock_tests (user_id) where status = 'in_progress';

create trigger mock_tests_touch
before update on public.mock_tests
for each row execute function public.touch_updated_at();

alter table public.mock_tests enable row level security;
revoke all on table public.mock_tests from anon, authenticated;
grant select on table public.mock_tests to authenticated;

create policy "mock_tests: read own"
on public.mock_tests for select to authenticated using ((select auth.uid()) = user_id);
