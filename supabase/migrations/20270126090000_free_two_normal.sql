-- Free gets 2 items per list, Normal ones (2026-12). Reading and Listening already do (tests 1–2,
-- and only if Normal). Writing and Speaking opened every Normal item to Free; now only the first 2
-- published Normal items of each list are Free, the other Normal ones Gold:
--   Writing:  Task 1 Academic, Task 1 General Training, Task 2 (mock-only tasks stay Gold)
--   Speaking: Part 1 sets, Part 2 cue cards; a Part 3 discussion follows its card (and its own
--             difficulty), so the 2 free cards bring their Part 3 along
-- "First" is the oldest (created_at, then id), so adding content never moves the free ones; if one
-- is unpublished, re-rated or archived, the next oldest Normal item takes its place.
-- min_plan stops being a generated column (it now depends on other rows): a statement trigger
-- re-works the whole table after each change. Every reader (web locks and redirects, requirePlan in
-- the scoring Edge Functions, study_candidates) keeps reading min_plan as before.

-- plan_override: a plan set by hand for one item, as reading_tests has (a bonus item for everyone,
-- or a test fixture); it wins over the rule. Mock-only Writing tasks stay Gold.
alter table public.writing_tasks add column plan_override public.plan_tier;
alter table public.speaking_topics add column plan_override public.plan_tier;
comment on column public.writing_tasks.plan_override is 'A plan set by hand for this task; wins over difficulty and the 2 free (not for mock-only tasks).';
comment on column public.speaking_topics.plan_override is 'A plan set by hand for this topic; wins over difficulty, the 2 free and its card.';

alter table public.writing_tasks alter column min_plan drop expression;
alter table public.speaking_topics alter column min_plan drop expression;
alter table public.writing_tasks alter column min_plan set default 'gold';
alter table public.speaking_topics alter column min_plan set default 'gold';

create function public.refresh_content_plans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Its own update changes only min_plan, which isn't in the triggers' column lists: no loop.
  if tg_table_name = 'writing_tasks' then
    with ranked as (
      select id, for_mock, difficulty, status, plan_override,
             row_number() over (
               partition by task_no, case when task_no = 1 then test_type end,
                            (status = 'published' and difficulty = 'normal' and not for_mock)
               order by created_at, id) as rn
        from public.writing_tasks
    ), wanted as (
      select id,
             case when for_mock then 'gold'
                  when plan_override is not null then plan_override
                  when difficulty = 'hard' then 'platinum'
                  when difficulty = 'medium' then 'gold'
                  when status = 'published' and rn <= 2 then 'free'
                  else 'gold' end::public.plan_tier as plan
        from ranked
    )
    update public.writing_tasks w set min_plan = x.plan
      from wanted x
     where w.id = x.id and w.min_plan is distinct from x.plan;
  else
    with ranked as (
      select id, part, parent_topic_id, difficulty, status, plan_override,
             row_number() over (
               partition by part, (status = 'published' and difficulty = 'normal')
               order by created_at, id) as rn
        from public.speaking_topics
    ), own as (
      select id, part, parent_topic_id, plan_override,
             case when difficulty = 'hard' then 'platinum'
                  when difficulty = 'medium' then 'gold'
                  when part = 3 then 'free'  -- a Normal discussion: its card decides
                  when status = 'published' and rn <= 2 then 'free'
                  else 'gold' end::public.plan_tier as plan
        from ranked
    ), wanted as (
      select o.id,
             case when o.plan_override is not null then o.plan_override
                  when o.part = 3 then greatest(o.plan, coalesce(c.plan, 'gold'::public.plan_tier))
                  else o.plan end as plan
        from own o
        left join own c on c.id = o.parent_topic_id
    )
    update public.speaking_topics s set min_plan = x.plan
      from wanted x
     where s.id = x.id and s.min_plan is distinct from x.plan;
  end if;
  return null;
end;
$$;

comment on function public.refresh_content_plans() is
  'Statement trigger on writing_tasks and speaking_topics: re-works min_plan (Free only for the first 2 published Normal items of each list, 2026-12).';
revoke all on function public.refresh_content_plans() from public, anon, authenticated;

create trigger writing_tasks_plans
after insert or delete or update of status, difficulty, for_mock, task_no, test_type, plan_override on public.writing_tasks
for each statement execute function public.refresh_content_plans();

create trigger speaking_topics_plans
after insert or delete or update of status, difficulty, part, parent_topic_id, plan_override on public.speaking_topics
for each statement execute function public.refresh_content_plans();

-- The refresh changes only min_plan: that isn't an edit, so it leaves updated_at alone.
drop trigger writing_tasks_touch on public.writing_tasks;
create trigger writing_tasks_touch
before update on public.writing_tasks
for each row when (old.min_plan is not distinct from new.min_plan)
execute function public.touch_updated_at();

drop trigger speaking_topics_touch on public.speaking_topics;
create trigger speaking_topics_touch
before update on public.speaking_topics
for each row when (old.min_plan is not distinct from new.min_plan)
execute function public.touch_updated_at();

comment on column public.writing_tasks.min_plan is
  'The lowest plan that opens the task: Hard Platinum, Medium Gold, Normal Free for the first 2 published of its list (else Gold); mock-only Gold. Kept by refresh_content_plans.';
comment on column public.speaking_topics.min_plan is
  'The lowest plan that opens the topic: Hard Platinum, Medium Gold, Normal Free for the first 2 published Part 1 sets / cue cards (else Gold); Part 3 at least its card''s. Kept by refresh_content_plans.';

-- Re-work what's there now (one touch per table fires the refresh).
update public.writing_tasks set status = status where false;
update public.speaking_topics set status = status where false;
