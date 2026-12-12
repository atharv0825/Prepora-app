-- Academic only: Prepora no longer offers General Training. Onboarding stops asking for the test
-- type and asks for the student's weakest skill instead.
--
-- The ielts_test_type enum and every test_type column stay as they are: old General Training
-- tests, tasks, attempts and submissions keep loading, marking and showing. Students now only
-- see Academic content (the app filters on it; pick_next and the study plan filter on the
-- profile's test type, which is Academic for everyone after this migration).

-- 1. Every profile is Academic, including new sign-ups (the column default).
alter table public.profiles alter column test_type set default 'academic';
update public.profiles set test_type = 'academic' where test_type is distinct from 'academic';

-- 2. The skill the student finds hardest (asked in onboarding; optional, so students who
--    onboarded before this aren't sent back).
create type public.ielts_skill as enum ('listening', 'reading', 'writing', 'speaking');
comment on type public.ielts_skill is 'One of the four IELTS skills.';
grant usage on type public.ielts_skill to anon, authenticated, service_role;

alter table public.profiles add column weakest_skill public.ielts_skill;
comment on column public.profiles.weakest_skill is
  'The skill the student finds hardest (onboarding). Null = not answered.';

grant update (weakest_skill) on table public.profiles to authenticated;

-- 3. The beta review funnel counted "onboarded" as "has a test type". Every profile has one now,
--    so it counts the target band instead (the answer onboarding requires).
create or replace function public.admin_beta_review(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(least(coalesce(p_days, 7), 3650), 1));
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  with cohort as (
    select p.id, p.target_band
    from public.profiles p
    where p.created_at >= v_since and p.role = 'user'
  ),
  steps as (
    select
      c.id,
      c.target_band is not null as onboarded,
      (
        exists (select 1 from public.test_attempts t where t.user_id = c.id)
        or exists (select 1 from public.writing_submissions w where w.user_id = c.id)
        or exists (select 1 from public.speaking_sessions s where s.user_id = c.id)
      ) as tested,
      (
        exists (select 1 from public.writing_submissions w where w.user_id = c.id)
        or exists (select 1 from public.speaking_responses r where r.user_id = c.id)
      ) as ai_result,
      exists (
        select 1 from public.billing_grants g
        where g.user_id = c.id and g.provider_payment_id is not null and coalesce(g.amount_minor, 0) > 0
      ) as paid
    from cohort c
  ),
  ai as (
    select
      coalesce(sum(u.cost_usd), 0)::numeric as cost,
      coalesce(sum(u.credits_charged), 0)::bigint as credits,
      count(*)::bigint as calls,
      count(distinct u.user_id)::bigint as students
    from public.ai_usage u
    where u.created_at >= v_since
  )
  select jsonb_build_object(
    'days', greatest(least(coalesce(p_days, 7), 3650), 1),
    'since', v_since,
    'funnel', jsonb_build_object(
      'invited', (select count(*) from public.waitlist w where w.invited_at >= v_since),
      'signed_up', (select count(*) from steps),
      'onboarded', (select count(*) from steps where onboarded),
      'first_test', (select count(*) from steps where tested),
      'first_ai_result', (select count(*) from steps where ai_result),
      'paid', (select count(*) from steps where paid)
    ),
    'accuracy', coalesce((
      select jsonb_agg(jsonb_build_object('kind', a.kind, 'up', a.up, 'down', a.down) order by a.kind)
      from (
        select f.kind,
          count(*) filter (where f.rating = 'up') as up,
          count(*) filter (where f.rating = 'down') as down
        from public.result_feedback f
        where f.kind <> 'general' and f.updated_at >= v_since
        group by f.kind
      ) a
    ), '[]'::jsonb),
    'thumbs_down', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.updated_at desc)
      from (
        select f.id, f.kind, f.target_id, f.band_shown, f.reason, f.note, f.user_id, f.updated_at
        from public.result_feedback f
        where f.rating = 'down' and f.updated_at >= v_since
        order by f.updated_at desc
        limit 50
      ) d
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at desc)
      from (
        select f.id, f.note, f.page, f.screenshot_path, f.user_id, f.created_at
        from public.result_feedback f
        where f.kind = 'general' and f.created_at >= v_since
        order by f.created_at desc
        limit 50
      ) n
    ), '[]'::jsonb),
    'ai', (
      select jsonb_build_object(
        'cost_usd', round(ai.cost, 4),
        'credits', ai.credits,
        'calls', ai.calls,
        'students', ai.students,
        'cost_per_student', case when ai.students > 0 then round(ai.cost / ai.students, 4) end,
        'cost_per_credit', case when ai.credits > 0 then round(ai.cost / ai.credits, 5) end
      )
      from ai
    ),
    'revenue', coalesce((
      select jsonb_agg(jsonb_build_object('currency', r.currency, 'paid_minor', r.paid, 'payments', r.payments, 'refunded_minor', r.refunded, 'refunds', r.refunds) order by r.currency)
      from (
        select g.currency,
          coalesce(sum(g.amount_minor) filter (where g.created_at >= v_since), 0) as paid,
          count(*) filter (where g.created_at >= v_since) as payments,
          coalesce(sum(g.amount_minor) filter (where g.refunded_at >= v_since), 0) as refunded,
          count(*) filter (where g.refunded_at >= v_since) as refunds
        from public.billing_grants g
        where g.provider_payment_id is not null and coalesce(g.amount_minor, 0) > 0 and g.currency is not null
          and (g.created_at >= v_since or g.refunded_at >= v_since)
        group by g.currency
      ) r
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_beta_review(integer) from public, anon;
grant execute on function public.admin_beta_review(integer) to authenticated, service_role;
