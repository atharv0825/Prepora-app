-- M11-B5: weekly AI cost report. Real cost per credit, from ai_usage (one row per AI call: what it
-- really cost and how many credits it kept), against the budget of $0.01 of AI cost per credit.
-- Read by the admin panel (AI costs page). Admins only.
--
-- Credits are what each call finally kept: a failed call that was refunded logs 0, and the live
-- voice examiner logs the credits kept by time (examiner-live "stop"). The voice examiner's cost is
-- an estimate from the session length (Gemini Live doesn't return a cost per session), so its rows
-- are flagged `estimated`.

create function public.ai_cost_budget_per_credit()
returns numeric
language sql
immutable
set search_path = ''
as $$ select 0.01::numeric $$;

comment on function public.ai_cost_budget_per_credit() is 'M11-B5: the AI cost budget per credit in USD (1 credit ≈ $0.01).';

create function public.admin_ai_cost_report(p_weeks integer default 8)
returns table (
  week_start date,
  action_key text,
  calls integer,
  failed integer,
  credits integer,
  cost_usd numeric,
  cost_per_credit numeric,
  estimated boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;

  return query
  select
    (date_trunc('week', u.created_at at time zone 'UTC'))::date as week_start,
    u.action_key,
    count(*)::integer as calls,
    (count(*) filter (where not u.success))::integer as failed,
    coalesce(sum(u.credits_charged), 0)::integer as credits,
    round(coalesce(sum(u.cost_usd), 0), 6) as cost_usd,
    case when coalesce(sum(u.credits_charged), 0) > 0
      then round(coalesce(sum(u.cost_usd), 0) / sum(u.credits_charged), 5)
    end as cost_per_credit,
    bool_or(u.action_key = 'premium_voice') as estimated
  from public.ai_usage u
  where u.created_at >= (date_trunc('week', now() at time zone 'UTC') - make_interval(weeks => greatest(least(coalesce(p_weeks, 8), 52), 1) - 1)) at time zone 'UTC'
  group by 1, 2
  order by 1 desc, 6 desc;
end;
$$;

comment on function public.admin_ai_cost_report(integer) is
  'M11-B5: per ISO week (UTC, Monday) and action: calls, failed calls, credits kept, real AI cost and cost per credit, for the last p_weeks weeks (1–52). Admins only.';

revoke all on function public.admin_ai_cost_report(integer) from public, anon;
grant execute on function public.admin_ai_cost_report(integer) to authenticated;
