-- Mock tests built in the admin panel (2026-12). Until now a mock test took any Listening,
-- Reading, Writing and Speaking the student finished after starting it, with a weekly limit.
-- Now staff build fixed mock tests (Academic only for now), each with its own Listening test,
-- Reading test, Writing Task 1 and Task 2 and a Speaking Part 2 cue card (Part 1 is any set;
-- Part 3 is a discussion of that card), and say which plan each needs: Gold gets the ones marked
-- Gold, Platinum gets all. A student takes each mock test once (a given-up one can be restarted).
--
--   1. mock_test_sets: the mock tests staff build (RLS: published for everyone signed in)
--   2. mock_tests.set_id + one in-progress/completed go per student and set
--   3. A trigger on mock_tests: a set's sections only count with that set's content
--   4. start_mock_set(set_id), get_my_mock_sets()
--   5. advance_my_mock_test(): for a set, only picks up results from the set's content
--
-- The old free-form flow (start_mock_test, weekly limit) stays in the database but the app no
-- longer offers it.

-- ── 1. mock_test_sets ───────────────────────────────────────────────────────────────────────
create table public.mock_test_sets (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  -- Academic only for now (General Training needs its own Reading and Task 1).
  test_type public.ielts_test_type not null default 'academic' check (test_type = 'academic'),
  -- Gold: Gold and Platinum students; Platinum: Platinum only.
  min_plan public.plan_tier not null default 'platinum' check (min_plan in ('gold', 'platinum')),
  status public.content_status not null default 'draft',
  -- Order on the student's page (Mock test 1, 2, …).
  sort_order smallint not null default 1 check (sort_order between 1 and 99),
  listening_test_id uuid references public.listening_tests (id) on delete restrict,
  reading_test_id uuid references public.reading_tests (id) on delete restrict,
  writing_t1_task_id uuid references public.writing_tasks (id) on delete restrict,
  writing_t2_task_id uuid references public.writing_tasks (id) on delete restrict,
  -- A Part 2 cue card; the Part 3 discussion is one of its discussions (parent_topic_id).
  speaking_card_id uuid references public.speaking_topics (id) on delete restrict,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.mock_test_sets is
  'Mock tests built by staff: fixed Listening, Reading, Writing T1/T2 and Speaking cue card; min_plan gold or platinum.';

create trigger mock_test_sets_touch
before update on public.mock_test_sets
for each row execute function public.touch_updated_at();

-- Each slot holds the right kind of content; publishing needs every slot filled with published
-- content (a cue card with at least one published Part 3 discussion).
create function public.mock_test_sets_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reading_test_id is not null and not exists (
    select 1 from public.reading_tests t where t.id = new.reading_test_id and t.test_type = new.test_type) then
    raise exception 'The Reading test must be an % test', new.test_type using errcode = '23514';
  end if;
  if new.writing_t1_task_id is not null and not exists (
    select 1 from public.writing_tasks t where t.id = new.writing_t1_task_id and t.task_no = 1 and t.test_type = new.test_type) then
    raise exception 'Writing Task 1 must be an % Task 1', new.test_type using errcode = '23514';
  end if;
  if new.writing_t2_task_id is not null and not exists (
    select 1 from public.writing_tasks t where t.id = new.writing_t2_task_id and t.task_no = 2) then
    raise exception 'Writing Task 2 must be a Task 2' using errcode = '23514';
  end if;
  if new.speaking_card_id is not null and not exists (
    select 1 from public.speaking_topics t where t.id = new.speaking_card_id and t.part = 2) then
    raise exception 'Speaking must be a Part 2 cue card' using errcode = '23514';
  end if;

  -- Once students have taken it, its parts stay (their results point at them): make a new one.
  if tg_op = 'UPDATE' and row(new.listening_test_id, new.reading_test_id, new.writing_t1_task_id, new.writing_t2_task_id, new.speaking_card_id)
      is distinct from row(old.listening_test_id, old.reading_test_id, old.writing_t1_task_id, old.writing_t2_task_id, old.speaking_card_id)
     and exists (select 1 from public.mock_tests m where m.set_id = new.id and m.status <> 'abandoned') then
    raise exception 'Students have taken this mock test, so its parts can''t change: add a new mock test instead' using errcode = '23514';
  end if;

  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published' or
      row(new.listening_test_id, new.reading_test_id, new.writing_t1_task_id, new.writing_t2_task_id, new.speaking_card_id)
      is distinct from row(old.listening_test_id, old.reading_test_id, old.writing_t1_task_id, old.writing_t2_task_id, old.speaking_card_id)) then
    if new.listening_test_id is null or new.reading_test_id is null or new.writing_t1_task_id is null
       or new.writing_t2_task_id is null or new.speaking_card_id is null then
      raise exception 'Choose all five parts before publishing' using errcode = '23514';
    end if;
    if not exists (select 1 from public.listening_tests t where t.id = new.listening_test_id and t.status = 'published')
       or not exists (select 1 from public.reading_tests t where t.id = new.reading_test_id and t.status = 'published')
       or not exists (select 1 from public.writing_tasks t where t.id = new.writing_t1_task_id and t.status = 'published')
       or not exists (select 1 from public.writing_tasks t where t.id = new.writing_t2_task_id and t.status = 'published')
       or not exists (select 1 from public.speaking_topics t where t.id = new.speaking_card_id and t.status = 'published') then
      raise exception 'Every part must be published first' using errcode = '23514';
    end if;
    if not exists (select 1 from public.speaking_topics d where d.parent_topic_id = new.speaking_card_id and d.part = 3 and d.status = 'published') then
      raise exception 'The cue card needs a published Part 3 discussion' using errcode = '23514';
    end if;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.mock_test_sets_check() from public, anon, authenticated;

create trigger mock_test_sets_check
before insert or update on public.mock_test_sets
for each row execute function public.mock_test_sets_check();

alter table public.mock_test_sets enable row level security;

grant select, insert, update, delete on table public.mock_test_sets to authenticated;
grant all on table public.mock_test_sets to service_role;

create policy "mock_test_sets: signed-in read published"
on public.mock_test_sets for select to authenticated
using (status = 'published');

create policy "mock_test_sets: staff read all"
on public.mock_test_sets for select to authenticated
using ((select public.is_staff()));

create policy "mock_test_sets: staff insert"
on public.mock_test_sets for insert to authenticated
with check ((select public.is_staff()));

create policy "mock_test_sets: staff update"
on public.mock_test_sets for update to authenticated
using ((select public.is_staff())) with check ((select public.is_staff()));

-- Published ones are archived, not deleted (and taken ones can't be: mock_tests point at them).
create policy "mock_test_sets: staff delete unpublished"
on public.mock_test_sets for delete to authenticated
using ((select public.is_staff()) and status <> 'published');

-- ── 2. mock_tests.set_id ────────────────────────────────────────────────────────────────────
alter table public.mock_tests
  add column set_id uuid references public.mock_test_sets (id) on delete restrict;

comment on column public.mock_tests.set_id is
  'The staff-built mock test taken (null: the old free-form mock test).';

-- Each mock test once: one in progress or completed per student and set (given up = can restart).
create unique index mock_tests_one_per_set on public.mock_tests (user_id, set_id)
  where set_id is not null and status in ('in_progress', 'completed');

-- ── 3. Only the set's own content counts ────────────────────────────────────────────────────
create function public.mock_tests_set_content()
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
  -- Speaking: the Part 2 answer is on the set's cue card; Part 3 (by parts) discusses it.
  if new.speaking_session_id is distinct from old.speaking_session_id and new.speaking_session_id is not null
     and not exists (select 1 from public.speaking_responses r
                     where r.session_id = new.speaking_session_id and r.part = 2 and r.topic_id = v_set.speaking_card_id) then
    raise exception 'not this mock test''s cue card' using errcode = '22023';
  end if;
  if new.speaking_part_session_ids is distinct from old.speaking_part_session_ids and new.speaking_part_session_ids is not null
     and (not exists (select 1 from public.speaking_responses r
                      where r.session_id = new.speaking_part_session_ids[2] and r.part = 2 and r.topic_id = v_set.speaking_card_id)
          or not exists (select 1 from public.speaking_responses r join public.speaking_topics t on t.id = r.topic_id
                         where r.session_id = new.speaking_part_session_ids[3] and r.part = 3 and t.parent_topic_id = v_set.speaking_card_id)) then
    raise exception 'not this mock test''s cue card' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.mock_tests_set_content() from public, anon, authenticated;

create trigger mock_tests_set_content
before update on public.mock_tests
for each row execute function public.mock_tests_set_content();

-- ── 4. Start one, list them ─────────────────────────────────────────────────────────────────
create function public.start_mock_set(p_set_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_set public.mock_test_sets%rowtype;
  v_open uuid;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('prepora.mock:' || v_user::text, 0));
  select * into v_set from public.mock_test_sets where id = p_set_id and status = 'published';
  if not found then
    raise exception 'mock test not found' using errcode = 'PT404';
  end if;
  if not public.has_plan(v_set.min_plan) then
    return jsonb_build_object('ok', false, 'code', 'plan_required', 'plan', v_set.min_plan);
  end if;
  select id into v_open from public.mock_tests where user_id = v_user and status = 'in_progress';
  if v_open is not null then
    return jsonb_build_object('ok', false, 'code', 'conflict', 'mock_test_id', v_open);
  end if;
  if exists (select 1 from public.mock_tests where user_id = v_user and set_id = p_set_id and status = 'completed') then
    return jsonb_build_object('ok', false, 'code', 'already_taken');
  end if;
  insert into public.mock_tests (user_id, test_type, set_id) values (v_user, v_set.test_type, p_set_id) returning id into v_id;
  return jsonb_build_object('ok', true, 'mock_test_id', v_id);
end;
$$;

comment on function public.start_mock_set(uuid) is
  'Starts a staff-built mock test: published, in the student''s plan (min_plan), once each, one in progress at a time.';

revoke all on function public.start_mock_set(uuid) from public, anon;
grant execute on function public.start_mock_set(uuid) to authenticated, service_role;

-- The published mock tests for the student's page: plan, whether it's open to them, their go at
-- it (newest), and what each section uses (titles for the page, ids for the links).
create function public.get_my_mock_sets()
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
      'speaking_card', jsonb_build_object('id', s.speaking_card_id, 'title', sc.title),
      'mine', (select jsonb_build_object('mock_test_id', m.id, 'status', m.status, 'overall_band', m.overall_band, 'finished_at', m.finished_at)
               from public.mock_tests m where m.user_id = v_user and m.set_id = s.id
               order by m.started_at desc limit 1))
      order by s.sort_order, s.published_at)
    from public.mock_test_sets s
    join public.listening_tests lt on lt.id = s.listening_test_id
    join public.reading_tests rt on rt.id = s.reading_test_id
    join public.writing_tasks w1 on w1.id = s.writing_t1_task_id
    join public.writing_tasks w2 on w2.id = s.writing_t2_task_id
    join public.speaking_topics sc on sc.id = s.speaking_card_id
    where s.status = 'published'
  ), '[]'::jsonb);
end;
$$;

comment on function public.get_my_mock_sets() is
  'Published staff-built mock tests with the student''s access (min_plan) and latest go at each.';

revoke all on function public.get_my_mock_sets() from public, anon;
grant execute on function public.get_my_mock_sets() to authenticated, service_role;

-- ── 5. advance_my_mock_test: a set only takes its own content ───────────────────────────────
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

  if v_mock.speaking_band is null then
    select s.id into v_ref from public.speaking_sessions s
    where s.user_id = v_user and s.mode = 'full_test' and s.status = 'completed' and s.started_at >= v_mock.started_at
      and (v_mock.set_id is null or exists (select 1 from public.speaking_responses r
                                            where r.session_id = s.id and r.part = 2 and r.topic_id = v_set.speaking_card_id))
    order by s.completed_at desc limit 1;
    if v_ref is not null then
      perform public.record_mock_module(v_mock.id, 'speaking', jsonb_build_object('session_id', v_ref));
    else
      select array_agg((
        select s.id from public.speaking_sessions s
        where s.user_id = v_user and s.mode = ('part' || n)::public.speaking_session_mode and s.status = 'completed'
          and s.started_at >= v_mock.started_at
          and (v_mock.set_id is null or n = 1
               or (n = 2 and exists (select 1 from public.speaking_responses r
                                     where r.session_id = s.id and r.part = 2 and r.topic_id = v_set.speaking_card_id))
               or (n = 3 and exists (select 1 from public.speaking_responses r join public.speaking_topics t on t.id = r.topic_id
                                     where r.session_id = s.id and r.part = 3 and t.parent_topic_id = v_set.speaking_card_id)))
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
  'Records every section of the student''s mock test in progress finished since it started, in order (M10-F3); a staff-built one only takes its own content. Returns the mock test or null.';

revoke all on function public.advance_my_mock_test() from public, anon;
grant execute on function public.advance_my_mock_test() to authenticated, service_role;
