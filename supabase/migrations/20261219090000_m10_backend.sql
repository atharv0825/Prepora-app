-- M10-B1, M10-B3 (storage), M10-B4: daily full tests, live examiner sessions, mock tests.
--
-- M10-B1. Paid plans allow plans.limits.daily_full_tests NEW full tests a day in each section,
-- counted in the student's time zone. Today Writing and Speaking are practised a task / a part
-- at a time, so a full test is counted per piece: N full tests a day =
--   Reading, Listening:  N new tests             (part 0)
--   Writing:             N new Task 1s and N new Task 2s   (part = task_no)
--   Speaking:            N new topics in each of Parts 1, 2 and 3   (part = speaking part)
-- "New" = the student has never done that test / task / topic: repeats are free. A piece counts
-- when its result is SAVED (graded test, scored answer), in the same transaction, so a test
-- that's abandoned or fails to score uses nothing; the module pages show what's left before the
-- student starts (get_my_daily_tests). Free (daily_full_tests = 0) keeps the monthly allowances.
--
-- M10-B3. speaking_sessions keeps the live examiner's reservation and transcript.
-- M10-B4. Mock tests: start_mock_test / record_mock_module / abandon_mock_test.

-- ── 0. IELTS rounding (as ieltsRound in packages/shared/src/ielts/bands.ts) ──────────────────
create function public.ielts_round(p_average numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_average - floor(p_average) < 0.25 then floor(p_average)
    when p_average - floor(p_average) < 0.75 then floor(p_average) + 0.5
    else floor(p_average) + 1
  end;
$$;

comment on function public.ielts_round(numeric) is
  'Average → reported IELTS band: < .25 down, .25–< .75 → .5, ≥ .75 up (same as ieltsRound in TS).';

-- ── 1. daily_test_usage per part ────────────────────────────────────────────────────────────
alter table public.daily_test_usage drop constraint daily_test_usage_pkey;
alter table public.daily_test_usage add column part smallint not null default 0;
alter table public.daily_test_usage add primary key (user_id, day, module, part);
alter table public.daily_test_usage add constraint daily_test_usage_part_fits check (
  case module
    when 'writing' then part in (1, 2)
    when 'speaking' then part in (1, 2, 3)
    else part = 0
  end
);

comment on column public.daily_test_usage.part is
  '0 for Reading/Listening; Writing task number (1, 2); Speaking part (1, 2, 3). M10-B1.';

-- The student's local day and when it ends (profiles.timezone, else UTC; as streaks).
create function public.user_local_day(p_user_id uuid, out day date, out timezone text, out resets_at timestamptz)
language sql
stable
set search_path = ''
as $$
  with tz as (
    select coalesce((select p.timezone from public.profiles p where p.id = p_user_id), 'UTC') as name
  )
  select (now() at time zone tz.name)::date,
         tz.name,
         (((now() at time zone tz.name)::date + 1)::timestamp at time zone tz.name)
  from tz;
$$;

-- Has the student done this item before (so it isn't new)?
create function public.daily_item_done(p_user_id uuid, p_module public.practice_module, p_part smallint, p_item_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case p_module
    when 'reading' then exists (select 1 from public.test_attempts a where a.user_id = p_user_id and a.module = 'reading' and a.test_id = p_item_id)
    when 'listening' then exists (select 1 from public.test_attempts a where a.user_id = p_user_id and a.module = 'listening' and a.test_id = p_item_id)
    when 'writing' then exists (select 1 from public.writing_submissions s where s.user_id = p_user_id and s.task_id = p_item_id)
    else exists (select 1 from public.speaking_responses r where r.user_id = p_user_id and r.topic_id = p_item_id and r.part = p_part)
  end;
$$;

-- use_daily_test → DailyTestResult (packages/shared/src/api/daily-tests.ts).
--   ok true, counted false: no daily limit on this plan, or the item was done before.
--   ok true, counted true:  a new item, counted.
--   ok false, daily_tests_reached: today's new items of this kind are used up.
-- p_dry: check only, count nothing (Edge Functions check before spending AI money).
-- The student's row for the day is locked, so concurrent saves can't pass the limit.
create function public.use_daily_test(
  p_user_id uuid,
  p_module public.practice_module,
  p_part smallint,
  p_item_id uuid,
  p_dry boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_day record;
  v_used integer;
begin
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'unknown user' using errcode = '22023';
  end if;
  if not coalesce(case p_module when 'writing' then p_part in (1, 2)
                                when 'speaking' then p_part in (1, 2, 3)
                                else p_part = 0 end, false) then
    raise exception 'invalid part % for %', p_part, p_module using errcode = '22023';
  end if;

  v_limit := coalesce((public.user_plan_limits(p_user_id) ->> 'daily_full_tests')::integer, 0);
  select * into v_day from public.user_local_day(p_user_id);

  if not p_dry then
    insert into public.daily_test_usage (user_id, day, module, part) values (p_user_id, v_day.day, p_module, p_part)
    on conflict do nothing;
  end if;
  select u.used into v_used from public.daily_test_usage u
  where u.user_id = p_user_id and u.day = v_day.day and u.module = p_module and u.part = p_part
  for update;
  v_used := coalesce(v_used, 0);

  if v_limit = 0 or (p_item_id is not null and public.daily_item_done(p_user_id, p_module, p_part, p_item_id)) then
    return jsonb_build_object('ok', true, 'counted', false, 'module', p_module, 'used', v_used, 'limit', v_limit,
                              'resets_at', v_day.resets_at);
  end if;
  if v_used >= v_limit then
    return jsonb_build_object('ok', false, 'code', 'daily_tests_reached', 'module', p_module, 'used', v_used,
                              'limit', v_limit, 'resets_at', v_day.resets_at);
  end if;
  if not p_dry then
    update public.daily_test_usage u set used = u.used + 1
    where u.user_id = p_user_id and u.day = v_day.day and u.module = p_module and u.part = p_part;
  end if;
  return jsonb_build_object('ok', true, 'counted', not p_dry, 'module', p_module, 'used', v_used + (not p_dry)::int,
                            'limit', v_limit, 'resets_at', v_day.resets_at);
end;
$$;

comment on function public.use_daily_test(uuid, public.practice_module, smallint, uuid, boolean) is
  'Counts a new full test (piece) against plans.limits.daily_full_tests in the student''s day (M10-B1); '
  'repeats and plans without a daily limit are not counted. p_dry: check only. Service role only.';

revoke all on function public.user_local_day(uuid) from public, anon, authenticated;
revoke all on function public.daily_item_done(uuid, public.practice_module, smallint, uuid) from public, anon, authenticated;
revoke all on function public.use_daily_test(uuid, public.practice_module, smallint, uuid, boolean) from public, anon, authenticated;
grant execute on function public.use_daily_test(uuid, public.practice_module, smallint, uuid, boolean) to service_role;

-- get_my_daily_tests() → DailyTests. A section's "used" is its busiest piece (Writing: the more
-- of Task 1 / Task 2; Speaking: the most of Parts 1–3), i.e. how many full tests were begun.
create function public.get_my_daily_tests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer;
  v_day record;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  v_limit := coalesce((public.user_plan_limits(v_user) ->> 'daily_full_tests')::integer, 0);
  select * into v_day from public.user_local_day(v_user);

  return jsonb_build_object(
    'applies', v_limit > 0,
    'timezone', v_day.timezone,
    'day', v_day.day,
    'resets_at', v_day.resets_at,
    'modules', (
      select jsonb_agg(jsonb_build_object('module', m.module, 'used', coalesce(u.used, 0), 'limit', v_limit) order by m.ord)
      from unnest(array['reading', 'listening', 'writing', 'speaking']::public.practice_module[]) with ordinality as m(module, ord)
      left join lateral (
        select max(d.used) as used from public.daily_test_usage d
        where d.user_id = v_user and d.day = v_day.day and d.module = m.module
      ) u on true
    )
  );
end;
$$;

comment on function public.get_my_daily_tests() is 'Today''s new full tests per section for the signed-in student (M10-B1).';

revoke all on function public.get_my_daily_tests() from public, anon;
grant execute on function public.get_my_daily_tests() to authenticated;

-- ── 1b. Where pieces are saved ──────────────────────────────────────────────────────────────
-- Reading / Listening: record_test_attempt (same signature) uses the daily limit on paid plans
-- and the monthly allowance on Free. Returns allowance or daily_tests (the other one null).
create or replace function public.record_test_attempt(
  p_user_id uuid,
  p_module public.test_module,
  p_test_id uuid,
  p_answers jsonb,
  p_raw_score integer,
  p_band numeric,
  p_time_taken_sec integer default null,
  p_results jsonb default null,
  p_mode text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_allowance jsonb;
  v_daily jsonb;
  v_attempt uuid;
begin
  if coalesce((public.user_plan_limits(p_user_id) ->> 'daily_full_tests')::integer, 0) > 0 then
    v_daily := public.use_daily_test(p_user_id, p_module::text::public.practice_module, 0::smallint, p_test_id);
    if not (v_daily ->> 'ok')::boolean then
      return v_daily;
    end if;
  else
    v_allowance := public.use_allowance(p_user_id, p_module::text || '_tests');
    if not (v_allowance ->> 'ok')::boolean then
      return v_allowance;
    end if;
  end if;

  insert into public.test_attempts (user_id, module, test_id, answers, raw_score, band, time_taken_sec, results, mode)
  values (p_user_id, p_module, p_test_id, coalesce(p_answers, '{}'::jsonb), p_raw_score, p_band, p_time_taken_sec, p_results, p_mode)
  returning id into v_attempt;

  return jsonb_build_object('ok', true, 'attempt_id', v_attempt,
    'allowance', v_allowance - 'ok',
    'daily_tests', case when v_daily is null then null
                        else jsonb_build_object('module', v_daily -> 'module', 'used', v_daily -> 'used', 'limit', v_daily -> 'limit') end);
end;
$$;

comment on function public.record_test_attempt(uuid, public.test_module, uuid, jsonb, integer, numeric, integer, jsonb, text) is
  'Uses one daily full test (paid plans, M10-B1) or one monthly allowance (Free), then saves the graded attempt, atomically. Service role only.';

-- Writing and Speaking: counted by a trigger on the insert of the scored answer, so the count and
-- the save are one transaction. Over the limit → PT429 (the Edge Function maps it to 429 and
-- refunds the credits; it also checks with p_dry before calling the AI).
create function public.count_daily_test()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if tg_table_name = 'writing_submissions' then
    v_result := public.use_daily_test(new.user_id, 'writing',
      (select t.task_no from public.writing_tasks t where t.id = new.task_id)::smallint, new.task_id);
  else
    v_result := public.use_daily_test(new.user_id, 'speaking', new.part, new.topic_id);
  end if;
  if not (v_result ->> 'ok')::boolean then
    raise exception 'daily_tests_reached' using errcode = 'PT429', detail = v_result::text;
  end if;
  return new;
end;
$$;

revoke all on function public.count_daily_test() from public, anon, authenticated;

create trigger writing_submissions_daily_test
before insert on public.writing_submissions
for each row execute function public.count_daily_test();

create trigger speaking_responses_daily_test
before insert on public.speaking_responses
for each row execute function public.count_daily_test();

-- ── 2. Live examiner (M10-B3) ───────────────────────────────────────────────────────────────
-- Server-written (students may only insert a session's mode).
alter table public.speaking_sessions
  add column live_reservation_id uuid,
  add column live_started_at timestamptz,
  add column live_ended_reason text check (live_ended_reason in ('completed', 'student_ended', 'connection_lost', 'expired')),
  add column live_transcript jsonb check (live_transcript is null or jsonb_typeof(live_transcript) = 'array'),
  add constraint speaking_sessions_live_full_test check (live_started_at is null or mode = 'full_test');

comment on column public.speaking_sessions.live_transcript is
  'The live AI voice examiner''s transcript events (M10-B3, api/examiner-live.ts); null for other sessions.';

-- ── 3. Mock tests (M10-B4) ──────────────────────────────────────────────────────────────────
-- Each module is taken through its normal flow (which counts it as a daily full test); the
-- student then hands the result to the mock test, which checks it and stores the band.

-- start_mock_test(test_type): uses one monthly mock test (plans.limits.mock_tests).
create function public.start_mock_test(p_test_type public.ielts_test_type)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_open uuid;
  v_allowance jsonb;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select id into v_open from public.mock_tests where user_id = v_user and status = 'in_progress';
  if v_open is not null then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'mock_test_id', v_open);
  end if;
  v_allowance := public.use_allowance(v_user, 'mock_tests');
  if not (v_allowance ->> 'ok')::boolean then
    return v_allowance;
  end if;
  insert into public.mock_tests (user_id, test_type) values (v_user, p_test_type) returning id into v_id;
  return jsonb_build_object('ok', true, 'mock_test_id', v_id, 'allowance', v_allowance - 'ok');
end;
$$;

-- record_mock_module(id, module, refs): refs is
--   listening: {"attempt_id"}  reading: {"attempt_id"}
--   writing:   {"task1_submission_id", "task2_submission_id"}  speaking: {"session_id"}
-- Each must be the student's own, made after the mock test started, and fit its test type.
create function public.record_mock_module(p_mock_test_id uuid, p_module text, p_refs jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_mock public.mock_tests%rowtype;
  v_stage text;
  v_band numeric;
  v_ref uuid;
  v_ref2 uuid;
  v_b1 numeric;
  v_b2 numeric;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_mock from public.mock_tests where id = p_mock_test_id and user_id = v_user for update;
  if not found then
    raise exception 'mock test not found' using errcode = 'PT404';
  end if;
  v_stage := case
    when v_mock.status <> 'in_progress' then 'finished'
    when v_mock.listening_band is null then 'listening'
    when v_mock.reading_band is null then 'reading'
    when v_mock.writing_band is null then 'writing'
    when v_mock.speaking_band is null then 'speaking'
    else 'finished' end;
  if p_module is distinct from v_stage then
    raise exception 'this mock test is at %, not %', v_stage, p_module using errcode = 'PT409';
  end if;

  if p_module in ('listening', 'reading') then
    v_ref := (p_refs ->> 'attempt_id')::uuid;
    select a.band into v_band from public.test_attempts a
    where a.id = v_ref and a.user_id = v_user and a.module = p_module::public.test_module and a.created_at >= v_mock.started_at
      and (p_module = 'listening' or exists (select 1 from public.reading_tests t where t.id = a.test_id and t.test_type = v_mock.test_type));
    if v_band is null then
      raise exception 'no matching % attempt', p_module using errcode = '22023';
    end if;
    if p_module = 'listening' then
      update public.mock_tests set listening_attempt_id = v_ref, listening_band = v_band where id = v_mock.id;
    else
      update public.mock_tests set reading_attempt_id = v_ref, reading_band = v_band where id = v_mock.id;
    end if;

  elsif p_module = 'writing' then
    v_ref := (p_refs ->> 'task1_submission_id')::uuid;
    v_ref2 := (p_refs ->> 'task2_submission_id')::uuid;
    select s.band into v_b1 from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.id = v_ref and s.user_id = v_user and t.task_no = 1 and t.test_type = v_mock.test_type and s.created_at >= v_mock.started_at;
    select s.band into v_b2 from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.id = v_ref2 and s.user_id = v_user and t.task_no = 2 and s.created_at >= v_mock.started_at;
    if v_b1 is null or v_b2 is null then
      raise exception 'no matching Writing Task 1 and Task 2' using errcode = '22023';
    end if;
    -- Task 2 counts twice (mockWritingBand in ielts/mock-test.ts).
    update public.mock_tests set writing_t1_submission_id = v_ref, writing_t2_submission_id = v_ref2,
      writing_band = public.ielts_round((v_b1 + 2 * v_b2) / 3) where id = v_mock.id;

  elsif p_module = 'speaking' then
    v_ref := (p_refs ->> 'session_id')::uuid;
    select s.overall_band into v_band from public.speaking_sessions s
    where s.id = v_ref and s.user_id = v_user and s.mode = 'full_test' and s.status = 'completed' and s.started_at >= v_mock.started_at;
    if v_band is null then
      raise exception 'no finished full Speaking test' using errcode = '22023';
    end if;
    update public.mock_tests set speaking_session_id = v_ref, speaking_band = v_band,
      overall_band = public.ielts_round((listening_band + reading_band + writing_band + v_band) / 4),
      status = 'completed', finished_at = now()
    where id = v_mock.id;
  else
    raise exception 'unknown module %', p_module using errcode = '22023';
  end if;

  select * into v_mock from public.mock_tests where id = p_mock_test_id;
  return to_jsonb(v_mock) - 'user_id' - 'updated_at';
end;
$$;

create function public.abandon_mock_test(p_mock_test_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.mock_tests set status = 'abandoned', finished_at = now()
  where id = p_mock_test_id and user_id = auth.uid() and status = 'in_progress';
$$;

comment on function public.start_mock_test(public.ielts_test_type) is 'Starts a full mock test; uses one monthly mock test (M10-B4).';
comment on function public.record_mock_module(uuid, text, jsonb) is
  'Hands a finished module to the mock test, in order; the last one sets the overall band (M10-B4). PT404 / PT409 / 22023.';
comment on function public.abandon_mock_test(uuid) is 'Gives up the student''s mock test in progress (M10-B4).';

revoke all on function public.start_mock_test(public.ielts_test_type) from public, anon;
revoke all on function public.record_mock_module(uuid, text, jsonb) from public, anon;
revoke all on function public.abandon_mock_test(uuid) from public, anon;
grant execute on function public.start_mock_test(public.ielts_test_type) to authenticated;
grant execute on function public.record_mock_module(uuid, text, jsonb) to authenticated;
grant execute on function public.abandon_mock_test(uuid) to authenticated;
