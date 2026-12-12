-- Difficulty decides which plan opens an item too (2026-12): Free = Normal, Gold = Normal and
-- Medium, Platinum = everything (Hard included). For Reading and Listening it combines with the
-- number rule (20270110090000): an item opens for the higher of the two plans, so Free still gets
-- its 2 tests, and only Normal ones. A plan set by hand for one test (plan_override) still wins.
--
--   1. plan_for_difficulty(d): normal → free, medium → gold, hard → platinum
--   2. reading_tests / listening_tests: tests_before_plan uses the higher of number and
--      difficulty; admin_set_test_access re-works every practice test; existing tests re-worked
--   3. writing_tasks / speaking_topics: min_plan (new), kept from difficulty by a generated column;
--      mock-only Writing tasks are Gold, like mock Reading and Listening (the mock test decides)
--   4. study_candidates ("Pick for me", study plans): Writing and Speaking only offer what the
--      student's plan opens, as Reading and Listening already do
-- The Edge Functions that score Writing and Speaking check min_plan (403), like grade-test.

-- ── 0. Normal by default ────────────────────────────────────────────────────────────────────
-- 20270124090000 made Medium the default, back when difficulty was only a filter. Now Medium means
-- Gold, so the default is Normal: an item nobody has rated stays open as it was (Free tests 1–2,
-- the free samples, Writing and Speaking for everyone). Items still on that old default go back to
-- Normal (staging was set to Normal by hand already; production hasn't had 20270124090000 yet).
alter table public.reading_tests alter column difficulty set default 'normal';
alter table public.listening_tests alter column difficulty set default 'normal';
alter table public.writing_tasks alter column difficulty set default 'normal';
alter table public.speaking_topics alter column difficulty set default 'normal';
update public.reading_tests set difficulty = 'normal' where difficulty = 'medium';
update public.listening_tests set difficulty = 'normal' where difficulty = 'medium';
update public.writing_tasks set difficulty = 'normal' where difficulty = 'medium';
update public.speaking_topics set difficulty = 'normal' where difficulty = 'medium';

-- ── 1. plan_for_difficulty ──────────────────────────────────────────────────────────────────
create function public.plan_for_difficulty(p_difficulty public.content_difficulty)
returns public.plan_tier
language sql
immutable
set search_path = ''
as $$
  select case p_difficulty when 'hard' then 'platinum'::public.plan_tier
                           when 'medium' then 'gold'::public.plan_tier
                           else 'free'::public.plan_tier end;
$$;

comment on function public.plan_for_difficulty(public.content_difficulty) is
  'The lowest plan that opens an item of this difficulty: Normal Free, Medium Gold, Hard Platinum (2026-12).';
revoke all on function public.plan_for_difficulty(public.content_difficulty) from public, anon, authenticated;

-- ── 2. Reading and Listening: number and difficulty ─────────────────────────────────────────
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
    null; -- plan_override, else the number and difficulty
  elsif new.plan_override is distinct from old.plan_override then
    null; -- the override itself changed: it wins
  elsif new.min_plan is distinct from old.min_plan then
    new.plan_override := new.min_plan; -- min_plan set by hand: keep it
  end if;
  -- plan_tier is ordered free < gold < platinum: the higher of the two rules.
  new.min_plan := coalesce(new.plan_override,
    greatest(public.plan_for_test_no(v_module, new.test_no), public.plan_for_difficulty(new.difficulty)));
  return new;
end;
$$;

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
    where not for_mock and plan_override is null
      and min_plan is distinct from greatest(public.plan_for_test_no('reading', test_no), public.plan_for_difficulty(difficulty));
  else
    update public.listening_tests set test_no = test_no
    where not for_mock and plan_override is null
      and min_plan is distinct from greatest(public.plan_for_test_no('listening', test_no), public.plan_for_difficulty(difficulty));
  end if;
  perform public.write_audit('test_access.update', 'test_access_rules', p_module,
    public.jsonb_changes(v_before, (select to_jsonb(r) - 'updated_at' from public.test_access_rules r where module = p_module)));
end;
$$;

-- Existing practice tests follow the new rule (overrides and mock tests are left alone).
update public.reading_tests set test_no = test_no
where not for_mock and plan_override is null
  and min_plan is distinct from greatest(public.plan_for_test_no('reading', test_no), public.plan_for_difficulty(difficulty));
update public.listening_tests set test_no = test_no
where not for_mock and plan_override is null
  and min_plan is distinct from greatest(public.plan_for_test_no('listening', test_no), public.plan_for_difficulty(difficulty));

comment on column public.reading_tests.min_plan is
  'The lowest plan that opens the test: plan_override, else the higher of its number (test_access_rules) and its difficulty. Kept by trigger.';
comment on column public.listening_tests.min_plan is
  'The lowest plan that opens the test: plan_override, else the higher of its number (test_access_rules) and its difficulty. Kept by trigger.';

-- ── 3. Writing and Speaking: by difficulty ──────────────────────────────────────────────────
alter table public.writing_tasks
  add column min_plan public.plan_tier not null generated always as (
    case when for_mock then 'gold'::public.plan_tier
         when difficulty = 'hard' then 'platinum'::public.plan_tier
         when difficulty = 'medium' then 'gold'::public.plan_tier
         else 'free'::public.plan_tier end
  ) stored;

alter table public.speaking_topics
  add column min_plan public.plan_tier not null generated always as (
    case when difficulty = 'hard' then 'platinum'::public.plan_tier
         when difficulty = 'medium' then 'gold'::public.plan_tier
         else 'free'::public.plan_tier end
  ) stored;

comment on column public.writing_tasks.min_plan is
  'The lowest plan that opens the task, from its difficulty (Normal Free, Medium Gold, Hard Platinum); mock-only tasks Gold. Generated.';
comment on column public.speaking_topics.min_plan is
  'The lowest plan that opens the topic, from its difficulty (Normal Free, Medium Gold, Hard Platinum). Generated.';

-- ── 4. Pick for me / study plans: only what the plan opens ──────────────────────────────────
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
      and (w.test_type is null or v_type is null or w.test_type = v_type)
      and public.plan_rank(w.min_plan) <= v_rank;
  when 'speaking_p1', 'speaking_p2' then
    return query
    select s.id, s.title, jsonb_build_object('part', s.part),
           (select max(r.created_at) from public.speaking_responses r where r.user_id = p_user and r.topic_id = s.id)
    from public.speaking_topics s
    where s.status = 'published' and s.part = case p_kind when 'speaking_p1' then 1 else 2 end
      and public.plan_rank(s.min_plan) <= v_rank;
  when 'speaking_full' then
    -- A cue card that has a published Part 3 discussion, with a random Part 1 set to go with it,
    -- all three in the student's plan.
    return query
    select c.id, c.title,
           jsonb_build_object(
             'card', c.id,
             'p3', (select d.id from public.speaking_topics d where d.parent_topic_id = c.id and d.part = 3 and d.status = 'published' and public.plan_rank(d.min_plan) <= v_rank order by d.published_at desc limit 1),
             'p1', (select q.id from public.speaking_topics q where q.part = 1 and q.status = 'published' and public.plan_rank(q.min_plan) <= v_rank order by random() limit 1)
           ),
           (select max(r.created_at) from public.speaking_responses r where r.user_id = p_user and r.topic_id = c.id)
    from public.speaking_topics c
    where c.status = 'published' and c.part = 2 and public.plan_rank(c.min_plan) <= v_rank
      and exists (select 1 from public.speaking_topics d where d.parent_topic_id = c.id and d.part = 3 and d.status = 'published' and public.plan_rank(d.min_plan) <= v_rank)
      and exists (select 1 from public.speaking_topics q where q.part = 1 and q.status = 'published' and public.plan_rank(q.min_plan) <= v_rank);
  end case;
end;
$$;
