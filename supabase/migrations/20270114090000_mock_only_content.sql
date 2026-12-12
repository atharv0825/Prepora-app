-- Mock tests get their own content, and a Sunday queue (2026-12).
--
-- Until now a mock test picked practice tests (the ones students already see on the Listening,
-- Reading and Writing pages) and a Speaking cue card. Now:
--
--   1. listening_tests, reading_tests, writing_tasks get for_mock: content made only for mock
--      tests. It's never listed for practice (the app filters it; study plans skip it), it has
--      its own numbers ("Mock Test 1", "Academic Mock Test 1"), and it can't move between
--      practice and mock later. Its plan is Gold (mock tests start at Gold; which mock test a
--      student may take is decided by the mock test itself).
--   2. A mock test has no Speaking: Listening, Reading, Writing Task 1 and Task 2, all mock
--      content, each part in one mock test only. The overall band is the average of the three.
--   3. The queue: publish_on (a Sunday). Every hour a job publishes the queued mock tests whose
--      Sunday has reached 06:00 India time.
--   4. The old free-form mock tests are removed. Mock tests built from practice content are
--      removed, or archived if anyone took them (a go in progress on one is given up).

-- ── 1. Mock-only content ────────────────────────────────────────────────────────────────────
alter table public.listening_tests add column for_mock boolean not null default false;
alter table public.reading_tests add column for_mock boolean not null default false;
alter table public.writing_tasks add column for_mock boolean not null default false;

comment on column public.listening_tests.for_mock is
  'Made for mock tests only: never listed for practice, numbered apart (Mock Test N). Fixed at creation.';
comment on column public.reading_tests.for_mock is
  'Made for mock tests only: never listed for practice, numbered apart (Academic Mock Test N). Fixed at creation.';
comment on column public.writing_tasks.for_mock is
  'Made for mock tests only: never listed for practice. Fixed at creation.';

create function public.content_for_mock_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.for_mock is distinct from old.for_mock then
    raise exception 'Practice and mock content can''t be swapped: make a new one instead' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.content_for_mock_fixed() from public, anon, authenticated;

create trigger listening_tests_for_mock_fixed before update of for_mock on public.listening_tests
for each row execute function public.content_for_mock_fixed();
create trigger reading_tests_for_mock_fixed before update of for_mock on public.reading_tests
for each row execute function public.content_for_mock_fixed();
create trigger writing_tasks_for_mock_fixed before update of for_mock on public.writing_tasks
for each row execute function public.content_for_mock_fixed();

-- Numbers: practice and mock count separately.
alter table public.listening_tests
  drop constraint listening_tests_test_no_key,
  add constraint listening_tests_test_no_key unique (for_mock, test_no);
alter table public.reading_tests
  drop constraint reading_tests_type_no_key,
  add constraint reading_tests_type_no_key unique (test_type, for_mock, test_no);

create or replace function public.listening_tests_before_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- One lock for all Listening tests, so two created at once can't share a number.
    perform pg_advisory_xact_lock(hashtext('listening_tests.test_no'));
    select coalesce(max(test_no), 0) + 1 into new.test_no from public.listening_tests where for_mock = new.for_mock;
  else
    new.test_no := old.test_no; -- the number isn't edited by hand
  end if;
  if new.title is null or btrim(new.title) = '' then
    new.title := case when new.for_mock then 'Mock Test ' else 'Academic Test ' end || new.test_no;
  end if;
  return new;
end;
$$;

create function public.next_reading_test_no(p_type public.ielts_test_type, p_mock boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next integer;
begin
  perform pg_advisory_xact_lock(hashtext('reading_tests.test_no'), hashtext(p_type::text));
  select coalesce(max(test_no), 0) + 1 into v_next from public.reading_tests where test_type = p_type and for_mock = p_mock;
  return v_next;
end;
$$;

create function public.reading_test_title(p_type public.ielts_test_type, p_no integer, p_mock boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type when 'academic' then 'Academic' else 'General Training' end
         || case when p_mock then ' Mock' else '' end || ' Test ' || p_no;
$$;

create or replace function public.reading_tests_before_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.test_no := public.next_reading_test_no(new.test_type, new.for_mock);
    if new.title is null or btrim(new.title) = '' then
      new.title := public.reading_test_title(new.test_type, new.test_no, new.for_mock);
    end if;
  elsif new.test_type is distinct from old.test_type then
    -- Moved to the other type: the next number there; a title we generated follows it.
    new.test_no := public.next_reading_test_no(new.test_type, new.for_mock);
    if btrim(new.title) = public.reading_test_title(old.test_type, old.test_no, old.for_mock) then
      new.title := public.reading_test_title(new.test_type, new.test_no, new.for_mock);
    end if;
  else
    new.test_no := old.test_no; -- the number isn't edited by hand
    if new.title is null or btrim(new.title) = '' then
      new.title := public.reading_test_title(new.test_type, new.test_no, new.for_mock);
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.next_reading_test_no(public.ielts_test_type, boolean) from public, anon, authenticated;
revoke all on function public.reading_test_title(public.ielts_test_type, integer, boolean) from public, anon, authenticated;
drop function public.next_reading_test_no(public.ielts_test_type);
drop function public.reading_test_title(public.ielts_test_type, integer);

-- Plan: mock content is Gold (the mock test decides who takes it); practice as before.
create or replace function public.tests_before_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_module text := case tg_table_name when 'reading_tests' then 'reading' else 'listening' end;
begin
  if new.for_mock then
    new.plan_override := null;
    new.min_plan := 'gold';
    return new;
  end if;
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

-- admin_set_test_access only re-works practice tests (mock ones are always Gold).
create or replace function public.admin_set_test_access(p_module text, p_free_tests integer, p_gold_tests integer)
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
    where not for_mock and plan_override is null and min_plan is distinct from public.plan_for_test_no('reading', test_no);
  else
    update public.listening_tests set test_no = test_no
    where not for_mock and plan_override is null and min_plan is distinct from public.plan_for_test_no('listening', test_no);
  end if;
  perform public.write_audit('test_access.update', 'test_access_rules', p_module,
    public.jsonb_changes(v_before, (select to_jsonb(r) - 'updated_at' from public.test_access_rules r where module = p_module)));
end;
$$;

-- Study plans: practice content only.
create or replace function public.study_candidates(p_user uuid, p_kind public.study_item_kind)
returns table (item_id uuid, title text, extra jsonb, last_done timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_type public.ielts_test_type;
  v_rank integer;
begin
  select p.test_type, public.plan_rank(coalesce(p.plan, 'free')) into v_type, v_rank
  from public.profiles p where p.id = p_user;
  v_rank := coalesce(v_rank, 0);

  case p_kind
  when 'reading_test' then
    return query
    select t.id, t.title, '{}'::jsonb,
           (select max(a.created_at) from public.test_attempts a where a.user_id = p_user and a.module = 'reading' and a.test_id = t.id)
    from public.reading_tests t
    where t.status = 'published' and not t.for_mock and (v_type is null or t.test_type = v_type) and public.plan_rank(t.min_plan) <= v_rank;
  when 'listening_test' then
    return query
    select t.id, t.title, '{}'::jsonb,
           (select max(a.created_at) from public.test_attempts a where a.user_id = p_user and a.module = 'listening' and a.test_id = t.id)
    from public.listening_tests t
    where t.status = 'published' and not t.for_mock and public.plan_rank(t.min_plan) <= v_rank;
  when 'writing_t1', 'writing_t2' then
    return query
    select w.id, w.title, jsonb_build_object('task_no', w.task_no),
           (select max(s.created_at) from public.writing_submissions s where s.user_id = p_user and s.task_id = w.id)
    from public.writing_tasks w
    where w.status = 'published' and not w.for_mock
      and w.task_no = case p_kind when 'writing_t1' then 1 else 2 end
      and (w.test_type is null or v_type is null or w.test_type = v_type);
  when 'speaking_p1', 'speaking_p2' then
    return query
    select s.id, s.title, jsonb_build_object('part', s.part),
           (select max(r.created_at) from public.speaking_responses r where r.user_id = p_user and r.topic_id = s.id)
    from public.speaking_topics s
    where s.status = 'published' and s.part = case p_kind when 'speaking_p1' then 1 else 2 end;
  when 'speaking_full' then
    -- A cue card that has a published Part 3 discussion, with a random Part 1 set to go with it.
    return query
    select c.id, c.title,
           jsonb_build_object(
             'card', c.id,
             'p3', (select d.id from public.speaking_topics d where d.parent_topic_id = c.id and d.part = 3 and d.status = 'published' order by d.published_at desc limit 1),
             'p1', (select q.id from public.speaking_topics q where q.part = 1 and q.status = 'published' order by random() limit 1)
           ),
           (select max(r.created_at) from public.speaking_responses r where r.user_id = p_user and r.topic_id = c.id)
    from public.speaking_topics c
    where c.status = 'published' and c.part = 2
      and exists (select 1 from public.speaking_topics d where d.parent_topic_id = c.id and d.part = 3 and d.status = 'published')
      and exists (select 1 from public.speaking_topics q where q.part = 1 and q.status = 'published');
  end case;
end;
$$;

-- ── 4. Old mock tests out of the way (before the checks below get stricter) ────────────────────────────────────────────────────────
-- The old free-form mock tests (no set) are removed; ones in progress on a mock test built from
-- practice content are given up, so the student can start a new one.
delete from public.mock_tests where set_id is null;
update public.mock_tests set status = 'abandoned' where status = 'in_progress';
-- Mock tests built from practice content: removed when nobody took them, else archived.
delete from public.mock_test_sets s where not exists (select 1 from public.mock_tests m where m.set_id = s.id);
update public.mock_test_sets set status = 'archived' where status <> 'archived';

-- ── 2 and 3. No Speaking, mock content only, the queue ──────────────────────────────────────
alter table public.mock_test_sets drop column speaking_card_id;
alter table public.mock_test_sets
  add column publish_on date check (extract(isodow from publish_on) = 7);

comment on column public.mock_test_sets.publish_on is
  'Queued: published by the hourly job on this Sunday from 06:00 India time (a draft with every part ready). Null once published.';
comment on table public.mock_test_sets is
  'Mock tests built by staff from mock-only content: Listening, Reading, Writing T1/T2; min_plan gold or platinum; publish_on queues one for a Sunday.';

create or replace function public.mock_test_sets_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parts_changed boolean := tg_op = 'INSERT' or
    row(new.listening_test_id, new.reading_test_id, new.writing_t1_task_id, new.writing_t2_task_id)
    is distinct from row(old.listening_test_id, old.reading_test_id, old.writing_t1_task_id, old.writing_t2_task_id);
  v_publishing boolean := new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published' or v_parts_changed);
  v_queueing boolean := new.publish_on is not null and new.status = 'draft'
    and (tg_op = 'INSERT' or new.publish_on is distinct from old.publish_on or old.status is distinct from 'draft' or v_parts_changed);
  v_other text;
begin
  if v_parts_changed then
    if new.listening_test_id is not null and not exists (
      select 1 from public.listening_tests t where t.id = new.listening_test_id and t.for_mock) then
      raise exception 'The Listening test must be a mock Listening test' using errcode = '23514';
    end if;
    if new.reading_test_id is not null and not exists (
      select 1 from public.reading_tests t where t.id = new.reading_test_id and t.for_mock and t.test_type = new.test_type) then
      raise exception 'The Reading test must be an % mock Reading test', new.test_type using errcode = '23514';
    end if;
    if new.writing_t1_task_id is not null and not exists (
      select 1 from public.writing_tasks t where t.id = new.writing_t1_task_id and t.for_mock and t.task_no = 1 and t.test_type = new.test_type) then
      raise exception 'Writing Task 1 must be an % mock Task 1', new.test_type using errcode = '23514';
    end if;
    if new.writing_t2_task_id is not null and not exists (
      select 1 from public.writing_tasks t where t.id = new.writing_t2_task_id and t.for_mock and t.task_no = 2) then
      raise exception 'Writing Task 2 must be a mock Task 2' using errcode = '23514';
    end if;
    -- One mock test per piece of mock content (checked here, under a lock, so the generated
    -- types keep these links many-to-one).
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('prepora.mock_test_sets.parts', 0));
    select s.title into v_other from public.mock_test_sets s
    where s.id <> new.id and (s.listening_test_id = new.listening_test_id or s.reading_test_id = new.reading_test_id
      or s.writing_t1_task_id = new.writing_t1_task_id or s.writing_t2_task_id = new.writing_t2_task_id)
    limit 1;
    if v_other is not null then
      raise exception 'A part is already used in "%": each mock test needs its own', v_other using errcode = '23514';
    end if;
  end if;

  -- Once students have taken it, its parts stay (their results point at them): make a new one.
  if tg_op = 'UPDATE' and v_parts_changed
     and exists (select 1 from public.mock_tests m where m.set_id = new.id and m.status <> 'abandoned') then
    raise exception 'Students have taken this mock test, so its parts can''t change: add a new mock test instead' using errcode = '23514';
  end if;

  if v_publishing or v_queueing then
    if new.listening_test_id is null or new.reading_test_id is null or new.writing_t1_task_id is null
       or new.writing_t2_task_id is null then
      raise exception 'Choose all four parts first' using errcode = '23514';
    end if;
    if not exists (select 1 from public.listening_tests t where t.id = new.listening_test_id and t.status = 'published')
       or not exists (select 1 from public.reading_tests t where t.id = new.reading_test_id and t.status = 'published')
       or not exists (select 1 from public.writing_tasks t where t.id = new.writing_t1_task_id and t.status = 'published')
       or not exists (select 1 from public.writing_tasks t where t.id = new.writing_t2_task_id and t.status = 'published') then
      raise exception 'Every part must be published first' using errcode = '23514';
    end if;
  end if;

  if new.status <> 'draft' then
    new.publish_on := null; -- published or archived: no longer queued
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

-- A set's sections only count with its own content (no Speaking any more).
create or replace function public.mock_tests_set_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_set public.mock_test_sets%rowtype;
begin
  if new.set_id is null then
    return new;
  end if;
  select * into v_set from public.mock_test_sets where id = new.set_id;

  if new.listening_attempt_id is distinct from old.listening_attempt_id and new.listening_attempt_id is not null
     and not exists (select 1 from public.test_attempts a where a.id = new.listening_attempt_id and a.test_id = v_set.listening_test_id) then
    raise exception 'not this mock test''s Listening test' using errcode = '22023';
  end if;
  if new.reading_attempt_id is distinct from old.reading_attempt_id and new.reading_attempt_id is not null
     and not exists (select 1 from public.test_attempts a where a.id = new.reading_attempt_id and a.test_id = v_set.reading_test_id) then
    raise exception 'not this mock test''s Reading test' using errcode = '22023';
  end if;
  if new.writing_t1_submission_id is distinct from old.writing_t1_submission_id and new.writing_t1_submission_id is not null
     and not exists (select 1 from public.writing_submissions s where s.id = new.writing_t1_submission_id and s.task_id = v_set.writing_t1_task_id) then
    raise exception 'not this mock test''s Writing Task 1' using errcode = '22023';
  end if;
  if new.writing_t2_submission_id is distinct from old.writing_t2_submission_id and new.writing_t2_submission_id is not null
     and not exists (select 1 from public.writing_submissions s where s.id = new.writing_t2_submission_id and s.task_id = v_set.writing_t2_task_id) then
    raise exception 'not this mock test''s Writing Task 2' using errcode = '22023';
  end if;
  if new.speaking_band is distinct from old.speaking_band and new.speaking_band is not null then
    raise exception 'this mock test has no Speaking' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- The hourly job: publish the queued mock tests whose Sunday has reached 06:00 India time. One
-- that can't be published (a part was unpublished since) stays queued, with a warning in the log.
create function public.publish_due_mock_sets()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_done integer := 0;
begin
  for v_id in
    select s.id from public.mock_test_sets s
    where s.status = 'draft' and s.publish_on is not null
      and ((s.publish_on + time '06:00') at time zone 'Asia/Kolkata') <= now()
    order by s.publish_on, s.sort_order
  loop
    begin
      update public.mock_test_sets set status = 'published' where id = v_id;
      v_done := v_done + 1;
    exception when others then
      raise warning 'mock test % not published: %', v_id, sqlerrm;
    end;
  end loop;
  return v_done;
end;
$$;

comment on function public.publish_due_mock_sets() is
  'Publishes queued mock tests (publish_on, a Sunday) from 06:00 India time. Run hourly by pg_cron.';
revoke all on function public.publish_due_mock_sets() from public, anon, authenticated;
grant execute on function public.publish_due_mock_sets() to service_role;

-- Hourly at :05 (06:05 India time on Sunday at the latest). Re-running replaces the job.
select cron.schedule('prepora-mock-test-queue', '5 * * * *', 'select public.publish_due_mock_sets()');

-- ── Student side: the list, recording sections, finishing after Writing ─────────────────────
create or replace function public.get_my_mock_sets()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign in to see your mock tests' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'test_type', s.test_type, 'min_plan', s.min_plan, 'sort_order', s.sort_order,
      'open', public.has_plan(s.min_plan),
      'listening', jsonb_build_object('id', s.listening_test_id, 'title', lt.title),
      'reading', jsonb_build_object('id', s.reading_test_id, 'title', rt.title),
      'writing_t1', jsonb_build_object('id', s.writing_t1_task_id, 'title', w1.title),
      'writing_t2', jsonb_build_object('id', s.writing_t2_task_id, 'title', w2.title),
      'mine', (select jsonb_build_object('mock_test_id', m.id, 'status', m.status, 'overall_band', m.overall_band, 'finished_at', m.finished_at)
               from public.mock_tests m where m.user_id = v_user and m.set_id = s.id
               order by m.started_at desc limit 1))
      order by s.sort_order, s.published_at)
    from public.mock_test_sets s
    join public.listening_tests lt on lt.id = s.listening_test_id
    join public.reading_tests rt on rt.id = s.reading_test_id
    join public.writing_tasks w1 on w1.id = s.writing_t1_task_id
    join public.writing_tasks w2 on w2.id = s.writing_t2_task_id
    where s.status = 'published'
  ), '[]'::jsonb);
end;
$$;

-- Same as 20261220090000, except a staff-built mock test finishes with Writing: its overall band
-- is the average of Listening, Reading and Writing.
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
    when v_mock.speaking_band is null and v_mock.set_id is null then 'speaking'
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
    v_band := public.ielts_round((v_b1 + 2 * v_b2) / 3);
    if v_mock.set_id is null then
      update public.mock_tests set writing_t1_submission_id = v_ref, writing_t2_submission_id = v_ref2,
        writing_band = v_band where id = v_mock.id;
    else
      update public.mock_tests set writing_t1_submission_id = v_ref, writing_t2_submission_id = v_ref2, writing_band = v_band,
        overall_band = public.ielts_round((listening_band + reading_band + v_band) / 3),
        status = 'completed', finished_at = now()
      where id = v_mock.id;
    end if;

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

create or replace function public.advance_my_mock_test()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_mock public.mock_tests%rowtype;
  v_set public.mock_test_sets%rowtype;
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
  if v_mock.set_id is not null then
    select * into v_set from public.mock_test_sets where id = v_mock.set_id;
  end if;

  if v_mock.listening_band is null then
    select a.id into v_ref from public.test_attempts a
    where a.user_id = v_user and a.module = 'listening' and a.created_at >= v_mock.started_at
      and (v_mock.set_id is null or a.test_id = v_set.listening_test_id)
    order by a.created_at desc limit 1;
    if v_ref is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'listening', jsonb_build_object('attempt_id', v_ref));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  if v_mock.reading_band is null then
    select a.id into v_ref from public.test_attempts a join public.reading_tests t on t.id = a.test_id
    where a.user_id = v_user and a.module = 'reading' and t.test_type = v_mock.test_type
      and a.created_at >= v_mock.started_at and a.created_at > (select l.created_at from public.test_attempts l where l.id = v_mock.listening_attempt_id)
      and (v_mock.set_id is null or a.test_id = v_set.reading_test_id)
    order by a.created_at desc limit 1;
    if v_ref is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'reading', jsonb_build_object('attempt_id', v_ref));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  if v_mock.writing_band is null then
    select s.id into v_ref from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.user_id = v_user and t.task_no = 1 and t.test_type = v_mock.test_type and s.created_at >= v_mock.started_at
      and (v_mock.set_id is null or s.task_id = v_set.writing_t1_task_id)
    order by s.created_at desc limit 1;
    select s.id into v_ref2 from public.writing_submissions s join public.writing_tasks t on t.id = s.task_id
    where s.user_id = v_user and t.task_no = 2 and s.created_at >= v_mock.started_at
      and (v_mock.set_id is null or s.task_id = v_set.writing_t2_task_id)
    order by s.created_at desc limit 1;
    if v_ref is null or v_ref2 is null then return to_jsonb(v_mock) - 'user_id' - 'updated_at'; end if;
    perform public.record_mock_module(v_mock.id, 'writing', jsonb_build_object('task1_submission_id', v_ref, 'task2_submission_id', v_ref2));
    select * into v_mock from public.mock_tests where id = v_mock.id;
  end if;

  -- Speaking: only the old free-form mock test (a staff-built one finishes with Writing).
  if v_mock.status = 'in_progress' and v_mock.set_id is null and v_mock.speaking_band is null then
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

-- Grants (prod gives new objects to postgres only): kept from before for the replaced ones.
grant execute on function public.get_my_mock_sets() to authenticated, service_role;
grant execute on function public.advance_my_mock_test() to authenticated, service_role;
