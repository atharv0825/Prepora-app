-- M12-B5: the daily money check. Once a day the daily-checks Edge Function reads yesterday's
-- numbers (India time) from daily_ops_report() and sends a Sentry message when something is off:
--   * AI cost per credit spent over $0.01 (the pricing budget)
--   * the day's AI cost over app_config.ai_daily_cost_limit_usd
--   * the DeepSeek balance under app_config.deepseek_balance_warn_usd (read by the function)
--   * payment webhooks not processed after an hour (a captured payment without its credits)

alter table public.app_config
  add column ai_daily_cost_limit_usd numeric(10, 2) not null default 5 check (ai_daily_cost_limit_usd > 0),
  add column deepseek_balance_warn_usd numeric(10, 2) not null default 5 check (deepseek_balance_warn_usd >= 0);

comment on column public.app_config.ai_daily_cost_limit_usd is 'M12-B5: daily-checks warns when a day''s AI cost goes over this.';
comment on column public.app_config.deepseek_balance_warn_usd is 'M12-B5: daily-checks warns when the DeepSeek balance is under this.';

create function public.daily_ops_report(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with ai as (
    select coalesce(sum(cost_usd), 0)::numeric as cost, count(*) as calls
    from public.ai_usage
    where (created_at at time zone 'Asia/Kolkata')::date = p_day
  ),
  credits as (
    -- Credits students actually used: spends, minus spends given back (failed AI calls).
    select coalesce(sum(case when reason = 'spend' then -delta when reason = 'refund' and action_key is not null then -delta else 0 end), 0) as spent
    from public.credit_ledger
    where (created_at at time zone 'Asia/Kolkata')::date = p_day
  ),
  revenue as (
    select coalesce(jsonb_object_agg(currency, total), '{}'::jsonb) as by_currency
    from (
      select currency, sum(amount_minor) as total
      from public.billing_grants
      where amount_minor > 0 and currency is not null and (created_at at time zone 'Asia/Kolkata')::date = p_day
      group by currency
    ) r
  ),
  payments as (
    select count(*) as stuck, coalesce(jsonb_agg(event_id order by received_at), '[]'::jsonb) as ids
    from (
      select event_id, received_at from public.payment_events
      where processed_at is null and received_at < now() - interval '1 hour'
      order by received_at limit 20
    ) p
  )
  select jsonb_build_object(
    'day', p_day,
    'ai_cost_usd', ai.cost,
    'ai_calls', ai.calls,
    'credits_spent', credits.spent,
    'revenue_minor', revenue.by_currency,
    'stuck_payment_events', payments.stuck,
    'stuck_payment_event_ids', payments.ids,
    'ai_daily_cost_limit_usd', (select ai_daily_cost_limit_usd from public.app_config limit 1),
    'deepseek_balance_warn_usd', (select deepseek_balance_warn_usd from public.app_config limit 1)
  )
  from ai, credits, revenue, payments;
$$;

comment on function public.daily_ops_report(date) is
  'M12-B5: one day''s AI cost, credits used, revenue and stuck payment webhooks, for the daily-checks function.';

revoke all on function public.daily_ops_report(date) from public, anon, authenticated;
grant execute on function public.daily_ops_report(date) to service_role;

-- The daily trigger, like run_speaking_audio_cleanup: the same two Vault secrets (project_url and
-- the cron secret speaking_audio_cleanup_secret), so nothing new to set up. Without them it
-- returns 'not_configured' and calls nothing.
create function public.run_daily_checks()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'speaking_audio_cleanup_secret';
  if v_url is null or v_secret is null then
    return 'not_configured';
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/daily-checks',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cleanup-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  return 'requested';
end;
$$;

revoke all on function public.run_daily_checks() from public, anon, authenticated;
grant execute on function public.run_daily_checks() to service_role;

-- 02:30 UTC = 08:00 IST, for the India day that just ended.
select cron.schedule('prepora-daily-checks', '30 2 * * *', 'select public.run_daily_checks()');
