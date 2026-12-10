-- The admin Config and Referrals pages couldn't save ("Couldn't save. Please try again."): both
-- functions update their one-row table without a WHERE clause, and requests through the API run
-- with pg-safeupdate (session_preload_libraries for authenticated), which refuses an UPDATE
-- without one. Same functions, now with "where id" (each table's single row, id = true).

create or replace function public.admin_update_app_config(p jsonb)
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
    updated_at = now()
  where id;
  perform public.write_audit('app_config.update', 'app_config', 'config',
    public.jsonb_changes(v_before - 'updated_at' - 'beta_since', (select to_jsonb(c) - 'updated_at' - 'beta_since' from public.app_config c)));
end;
$$;

create or replace function public.admin_update_referral_program(p jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_before jsonb := (select to_jsonb(r) from public.referral_program r);
  v_after jsonb;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  update public.referral_program set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    referrer_credits = coalesce((p ->> 'referrer_credits')::integer, referrer_credits),
    invitee_credits = coalesce((p ->> 'invitee_credits')::integer, invitee_credits),
    credit_days = coalesce((p ->> 'credit_days')::integer, credit_days),
    monthly_cap = coalesce((p ->> 'monthly_cap')::integer, monthly_cap),
    updated_at = now()
  where id;
  v_after := (select to_jsonb(r) from public.referral_program r);
  perform public.write_audit('referral_program.update', 'referral_program', 'rules', public.jsonb_changes(v_before, v_after));
end;
$$;

-- Grants (create or replace keeps them; restated for prod's strict defaults).
grant execute on function public.admin_update_app_config(jsonb) to authenticated, service_role;
grant execute on function public.admin_update_referral_program(jsonb) to authenticated, service_role;
