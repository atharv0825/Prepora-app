-- M11-A1: the admin dashboard's numbers, the app config (maintenance mode, announcement banner,
-- beta mode) and the audit log viewer.
--
--   app_config                 one row. Everyone (signed out too) reads the public part through
--                              get_app_config(); admins change it with admin_update_app_config() (audited).
--   get_my_app_access()        for the signed-in student: is the app closed for maintenance, or are they
--                              waiting for a beta invite? Staff always get in.
--   admin_dashboard_metrics()  sign-ups by country, active students, conversions, revenue, AI cost.
--   admin_audit_log(...)       every admin change, newest first, filtered and paged.
--
-- Beta mode: while it's on, accounts created after it was switched on need a waitlist invite
-- (waitlist.invited_at for their email) to use the app; everyone else sees "you're on the list".
-- Nobody is deleted, and accounts from before beta mode keep working.

create table public.app_config (
  id boolean primary key default true check (id),
  maintenance_mode boolean not null default false,
  maintenance_message text not null default '' check (char_length(maintenance_message) <= 300),
  banner_active boolean not null default false,
  banner_text text not null default '' check (char_length(banner_text) <= 200),
  banner_tone text not null default 'info' check (banner_tone in ('info', 'warning')),
  beta_mode boolean not null default false,
  beta_since timestamptz,
  updated_at timestamptz not null default now(),
  check (not banner_active or char_length(trim(banner_text)) > 0)
);
insert into public.app_config default values;

comment on table public.app_config is 'M11-A1: maintenance mode, the announcement banner and beta mode (one row). Read through get_app_config(); changed by admins.';

alter table public.app_config enable row level security;
revoke all on table public.app_config from anon, authenticated;

-- ── Public config ───────────────────────────────────────────────────────────────────────────────
create function public.get_app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'maintenance_mode', c.maintenance_mode,
    'maintenance_message', c.maintenance_message,
    'banner', case when c.banner_active then jsonb_build_object('text', c.banner_text, 'tone', c.banner_tone) end,
    'beta_mode', c.beta_mode
  )
  from public.app_config c;
$$;

comment on function public.get_app_config() is 'M11-A1: the public app config (maintenance, banner, beta mode). Anyone may read it.';
revoke all on function public.get_app_config() from public;
grant execute on function public.get_app_config() to anon, authenticated;

-- ── The signed-in student's access ──────────────────────────────────────────────────────────────
-- {maintenance: bool, beta_waiting: bool}. Staff are never kept out.
create function public.get_my_app_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_cfg public.app_config;
  v_staff boolean;
  v_created timestamptz;
  v_email text;
  v_waiting boolean := false;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into v_cfg from public.app_config;
  v_staff := public.is_staff();
  if v_cfg.beta_mode and not v_staff then
    select created_at, lower(email) into v_created, v_email from auth.users where id = v_user;
    v_waiting := v_created >= coalesce(v_cfg.beta_since, '-infinity'::timestamptz)
      and not exists (select 1 from public.waitlist w where w.email = v_email and w.invited_at is not null);
  end if;
  return jsonb_build_object('maintenance', v_cfg.maintenance_mode and not v_staff, 'beta_waiting', v_waiting, 'message', v_cfg.maintenance_message);
end;
$$;

comment on function public.get_my_app_access() is 'M11-A1: whether maintenance mode or beta mode keeps the signed-in student out of the app.';
revoke all on function public.get_my_app_access() from public, anon;
grant execute on function public.get_my_app_access() to authenticated;

-- ── Admin: change the config ────────────────────────────────────────────────────────────────────
create function public.admin_update_app_config(p jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_before jsonb := (select to_jsonb(c) from public.app_config c);
  v_beta boolean := coalesce((p ->> 'beta_mode')::boolean, (v_before ->> 'beta_mode')::boolean);
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  update public.app_config set
    maintenance_mode = coalesce((p ->> 'maintenance_mode')::boolean, maintenance_mode),
    maintenance_message = coalesce(p ->> 'maintenance_message', maintenance_message),
    banner_active = coalesce((p ->> 'banner_active')::boolean, banner_active),
    banner_text = coalesce(p ->> 'banner_text', banner_text),
    banner_tone = coalesce(p ->> 'banner_tone', banner_tone),
    beta_mode = v_beta,
    -- Switching beta mode on starts the clock: accounts made from now on need an invite.
    beta_since = case when v_beta and not (v_before ->> 'beta_mode')::boolean then now()
                      when not v_beta then null else beta_since end,
    updated_at = now();
  perform public.write_audit('app_config.update', 'app_config', 'config',
    public.jsonb_changes(v_before - 'updated_at' - 'beta_since', (select to_jsonb(c) - 'updated_at' - 'beta_since' from public.app_config c)));
end;
$$;

revoke all on function public.admin_update_app_config(jsonb) from public, anon;
grant execute on function public.admin_update_app_config(jsonb) to authenticated;

-- ── Admin: the dashboard ────────────────────────────────────────────────────────────────────────
create function public.admin_dashboard_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month timestamptz := date_trunc('month', now());
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', jsonb_build_object(
      'total', (select count(*) from public.profiles),
      'today', (select count(*) from public.profiles where created_at >= date_trunc('day', now())),
      'last_7_days', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
      'last_30_days', (select count(*) from public.profiles where created_at >= now() - interval '30 days')
    ),
    -- Sign-ups in the last 30 days by country (unknown = null), most first.
    'signups_by_country', coalesce((
      select jsonb_agg(jsonb_build_object('country', x.country_code, 'count', x.n) order by x.n desc, x.country_code)
      from (select country_code, count(*) as n from public.profiles where created_at >= now() - interval '30 days' group by 1) x
    ), '[]'::jsonb),
    -- Active = did a scored practice (any module).
    'active', (
      with a as (
        select user_id, created_at from public.test_attempts
        union all select user_id, created_at from public.writing_submissions
        union all select user_id, created_at from public.speaking_responses
      )
      select jsonb_build_object(
        'today', count(distinct user_id) filter (where created_at >= date_trunc('day', now())),
        'last_7_days', count(distinct user_id) filter (where created_at >= now() - interval '7 days'),
        'last_30_days', count(distinct user_id) filter (where created_at >= now() - interval '30 days'))
      from a where created_at >= now() - interval '30 days'
    ),
    'plans', (select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) from (select plan::text, count(*) as n from public.profiles group by 1) x),
    -- First paid purchase per student: a conversion.
    'conversions', jsonb_build_object(
      'last_30_days', (select count(*) from (select user_id, min(created_at) as first_paid from public.billing_grants
                                             where user_id is not null and provider <> 'manual' and amount_minor > 0 group by 1) f
                       where f.first_paid >= now() - interval '30 days'),
      'paying_now', (select count(*) from public.profiles where plan in ('gold', 'platinum'))
    ),
    -- MRR: running monthly subscriptions (paid ones), per currency.
    'mrr', coalesce((
      select jsonb_object_agg(currency, total) from (
        select currency, sum(amount_minor) as total from public.subscriptions
        where kind = 'subscription' and status in ('active', 'past_due') and provider <> 'manual' and currency is not null
        group by currency) x
    ), '{}'::jsonb),
    -- Money in this month (net of refunds), per currency.
    'revenue_this_month', coalesce((
      select jsonb_object_agg(currency, total) from (
        select currency, sum(amount_minor) as total from public.billing_grants
        where created_at >= v_month and refunded_at is null and amount_minor is not null and currency is not null
        group by currency) x
    ), '{}'::jsonb),
    'ai_this_month', (
      select jsonb_build_object('cost_usd', round(coalesce(sum(cost_usd), 0), 4), 'credits', coalesce(sum(credits_charged), 0), 'calls', count(*))
      from public.ai_usage where created_at >= v_month
    ),
    'waitlist', jsonb_build_object(
      'total', (select count(*) from public.waitlist),
      'waiting', (select count(*) from public.waitlist where invited_at is null and user_id is null)
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_metrics() from public, anon;
grant execute on function public.admin_dashboard_metrics() to authenticated;

-- ── Admin: the audit log ────────────────────────────────────────────────────────────────────────
-- Newest first; filter by entity and by admin; page with p_before (the last row's id).
create function public.admin_audit_log(p_entity text default null, p_admin_id uuid default null, p_before bigint default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(x order by x.id desc) from (
        select a.id, a.action, a.entity, a.entity_id, a.details, a.at, a.admin_id,
               coalesce(p.full_name, u.email) as admin_name, u.email as admin_email
        from public.audit_log a
        left join auth.users u on u.id = a.admin_id
        left join public.profiles p on p.id = a.admin_id
        where (p_entity is null or a.entity = p_entity)
          and (p_admin_id is null or a.admin_id = p_admin_id)
          and (p_before is null or a.id < p_before)
        order by a.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) x
    ), '[]'::jsonb),
    'entities', coalesce((select jsonb_agg(e order by e) from (select distinct entity as e from public.audit_log) d), '[]'::jsonb),
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.admin_id, 'name', coalesce(p.full_name, u.email)) order by coalesce(p.full_name, u.email))
      from (select distinct admin_id from public.audit_log where admin_id is not null) d
      left join auth.users u on u.id = d.admin_id
      left join public.profiles p on p.id = d.admin_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_audit_log(text, uuid, bigint, integer) from public, anon;
grant execute on function public.admin_audit_log(text, uuid, bigint, integer) to authenticated;

-- The whole row for the Config page (the banner text is kept while the banner is off).
create function public.admin_get_app_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return (select to_jsonb(c) - 'id' from public.app_config c);
end;
$$;

revoke all on function public.admin_get_app_config() from public, anon;
grant execute on function public.admin_get_app_config() to authenticated;
