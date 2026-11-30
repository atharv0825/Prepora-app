-- M10-F3 support: the mock test picks up finished sections by itself, and Speaking can be the
-- three parts done one by one (Gold has no full Speaking test; Platinum's live examiner makes one).
--
--   * mock_tests.speaking_part_session_ids: Part 1, 2, 3 sessions when Speaking was done by part.
--   * record_mock_module: speaking refs may be {"session_id"} (a full test) or
--     {"part1_session_id", "part2_session_id", "part3_session_id"} (completed single-part sessions);
--     the band is then the IELTS-rounded mean of the three.
--   * advance_my_mock_test(): records every section the student has finished since the mock test
--     started (newest result of each), in order, and returns the mock test (or null). The mock
--     page calls it on every visit, so a student just takes each section through its usual page.

alter table public.mock_tests
  add column speaking_part_session_ids uuid[] check (speaking_part_session_ids is null or cardinality(speaking_part_session_ids) = 3);

create or replace function public.record_mock_module(p_mock_test_id uuid, p_module text, p_refs jsonb)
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
  v_parts uuid[];
  v_part_bands numeric[];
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
    update public.mock_tests set writing_t1_submission_id = v_ref, writing_t2_submission_id = v_ref2,
      writing_band = public.ielts_round((v_b1 + 2 * v_b2) / 3) where id = v_mock.id;

  elsif p_module = 'speaking' then
    if p_refs ? 'session_id' then
      v_ref := (p_refs ->> 'session_id')::uuid;
      select s.overall_band into v_band from public.speaking_sessions s
      where s.id = v_ref and s.user_id = v_user and s.mode = 'full_test' and s.status = 'completed' and s.started_at >= v_mock.started_at;
    else
      v_parts := array[(p_refs ->> 'part1_session_id')::uuid, (p_refs ->> 'part2_session_id')::uuid, (p_refs ->> 'part3_session_id')::uuid];
      select array_agg(s.overall_band order by g.n) into v_part_bands
      from unnest(v_parts) with ordinality as g(id, n)
      join public.speaking_sessions s on s.id = g.id
      where s.user_id = v_user and s.status = 'completed' and s.started_at >= v_mock.started_at
        and s.mode = ('part' || g.n)::public.speaking_session_mode and s.overall_band is not null;
      if cardinality(v_part_bands) = 3 then
        v_band := public.ielts_round((v_part_bands[1] + v_part_bands[2] + v_part_bands[3]) / 3);
      end if;
    end if;
    if v_band is null then
      raise exception 'no finished Speaking test (a full test, or Parts 1, 2 and 3)' using errcode = '22023';
    end if;
    update public.mock_tests set speaking_session_id = v_ref, speaking_part_session_ids = v_parts, speaking_band = v_band,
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

create function public.advance_my_mock_test()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_mock public.mock_tests%rowtype;
  v_ref uuid;
  v_ref2 uuid;
  v_parts uuid[];
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_mock from public.mock_tests where user_id = v_user and status = 'in_progress';
  if not found then
    return null;
  end if;

  if v_mock.listening_band is null then
    select a.id into v_ref from public.test_attempts a
    where a.user_id = v_user and a.module = 'listening' and a.created_at >= v_mock.started_at
    order by a.created_at desc limit 1;
    if v_ref is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'listening', jsonb_build_object('attempt_id', v_ref));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  if v_mock.reading_band is null then
    select a.id into v_ref from public.test_attempts a join public.reading_tests t on t.id = a.test_id
    where a.user_id = v_user and a.module = 'reading' and t.test_type = v_mock.test_type
      and a.created_at >= v_mock.started_at and a.created_at > (select l.created_at from public.test_attempts l where l.id = v_mock.listening_attempt_id)
    order by a.created_at desc limit 1;
    if v_ref is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'reading', jsonb_build_object('attempt_id', v_ref));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  if v_mock.writing_band is null then
    select s.id into v_ref from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.user_id = v_user and t.task_no = 1 and t.test_type = v_mock.test_type and s.created_at >= v_mock.started_at
    order by s.created_at desc limit 1;
    select s.id into v_ref2 from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.user_id = v_user and t.task_no = 2 and s.created_at >= v_mock.started_at
    order by s.created_at desc limit 1;
    if v_ref is null or v_ref2 is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'writing', jsonb_build_object('task1_submission_id', v_ref, 'task2_submission_id', v_ref2));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  if v_mock.speaking_band is null then
    select s.id into v_ref from public.speaking_sessions s
    where s.user_id = v_user and s.mode = 'full_test' and s.status = 'completed' and s.started_at >= v_mock.started_at
    order by s.completed_at desc limit 1;
    if v_ref is not null then
      perform public.record_mock_module(v_mock.id, 'speaking', jsonb_build_object('session_id', v_ref));
    else
      select array_agg((
        select s.id from public.speaking_sessions s
        where s.user_id = v_user and s.mode = ('part' || n)::public.speaking_session_mode and s.status = 'completed'
          and s.started_at >= v_mock.started_at
        order by s.completed_at desc limit 1) order by n)
      into v_parts from generate_series(1, 3) as n;
      if array_position(v_parts, null) is null then
        perform public.record_mock_module(v_mock.id, 'speaking',
          jsonb_build_object('part1_session_id', v_parts[1], 'part2_session_id', v_parts[2], 'part3_session_id', v_parts[3]));
      end if;
    end if;
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  return to_jsonb(v_mock) - 'user_id' - 'updated_at';
end;
$$;

comment on function public.advance_my_mock_test() is
  'Records every section of the student''s mock test in progress that they have finished since it started, in order (M10-F3). Returns the mock test or null.';

revoke all on function public.advance_my_mock_test() from public, anon;
grant execute on function public.advance_my_mock_test() to authenticated;
