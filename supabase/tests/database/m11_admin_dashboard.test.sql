-- M11-A1: app config, access checks, dashboard metrics and the audit log viewer
-- (20261229090000_admin_dashboard_config.sql).
begin;
select plan(17);

insert into auth.users (id, email, created_at) values
  ('ad000000-0000-0000-0000-000000000001', 'dash-admin@prepora.test', now() - interval '90 days'),
  ('ad000000-0000-0000-0000-000000000002', 'old-student@prepora.test', now() - interval '60 days'),
  ('ad000000-0000-0000-0000-000000000003', 'invited@prepora.test', now() + interval '1 second'),
  ('ad000000-0000-0000-0000-000000000004', 'stranger@prepora.test', now() + interval '1 second');
insert into public.profiles (id, role, country_code) values
  ('ad000000-0000-0000-0000-000000000001', 'admin', 'IN'),
  ('ad000000-0000-0000-0000-000000000002', 'user', 'NP'),
  ('ad000000-0000-0000-0000-000000000003', 'user', 'IN'),
  ('ad000000-0000-0000-0000-000000000004', 'user', 'IN')
on conflict (id) do update set role = excluded.role, country_code = excluded.country_code;
insert into public.waitlist (email, country_code, invited_at) values ('invited@prepora.test', 'IN', now());

create function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true) $$;

-- ── Config ──────────────────────────────────────────────────────────────────────────────────────
update public.app_config set maintenance_mode = false, banner_active = false, beta_mode = false, beta_since = null;
set local role anon;
select is(public.get_app_config() -> 'banner', 'null'::jsonb, 'no banner by default, readable signed out');
reset role;

select pg_temp.as_user('ad000000-0000-0000-0000-000000000002');
set local role authenticated;
select throws_ok($$ select public.admin_update_app_config('{"maintenance_mode": true}') $$, '42501', null, 'students can''t change the config');
select throws_ok($$ select public.admin_dashboard_metrics() $$, '42501', null, 'or read the dashboard');
select throws_ok($$ select public.admin_audit_log() $$, '42501', null, 'or the audit log');
reset role;

select pg_temp.as_user('ad000000-0000-0000-0000-000000000001');
set local role authenticated;
select public.admin_update_app_config('{"banner_active": true, "banner_text": "Exam season: new tests every week", "banner_tone": "info"}');
select throws_ok($$ select public.admin_update_app_config('{"banner_active": true, "banner_text": "  "}') $$, '23514', null, 'an active banner needs text');
reset role;
select is(public.get_app_config() -> 'banner' ->> 'text', 'Exam season: new tests every week', 'the banner is public');
select ok(exists (select 1 from public.audit_log where action = 'app_config.update' and details ? 'banner_text'), 'changes are audited with what changed');

-- Maintenance: students out, staff in.
select pg_temp.as_user('ad000000-0000-0000-0000-000000000001');
set local role authenticated;
select public.admin_update_app_config('{"maintenance_mode": true, "maintenance_message": "Back at 6 pm"}');
select is(public.get_my_app_access() ->> 'maintenance', 'false', 'admins still get in during maintenance');
reset role;
select pg_temp.as_user('ad000000-0000-0000-0000-000000000002');
set local role authenticated;
select is(public.get_my_app_access() ->> 'maintenance', 'true', 'students see maintenance');
select is(public.get_my_app_access() ->> 'message', 'Back at 6 pm', 'with the message');
reset role;

-- Beta mode: accounts from before keep working; new ones need an invite.
select pg_temp.as_user('ad000000-0000-0000-0000-000000000001');
set local role authenticated;
select public.admin_update_app_config('{"maintenance_mode": false, "beta_mode": true}');
reset role;
select pg_temp.as_user('ad000000-0000-0000-0000-000000000002');
set local role authenticated;
select is(public.get_my_app_access() ->> 'beta_waiting', 'false', 'an account from before beta mode keeps working');
reset role;
select pg_temp.as_user('ad000000-0000-0000-0000-000000000003');
set local role authenticated;
select is(public.get_my_app_access() ->> 'beta_waiting', 'false', 'a new account with a waitlist invite gets in');
reset role;
select pg_temp.as_user('ad000000-0000-0000-0000-000000000004');
set local role authenticated;
select is(public.get_my_app_access() ->> 'beta_waiting', 'true', 'a new account without an invite waits');
reset role;

-- ── Dashboard and audit log ─────────────────────────────────────────────────────────────────────
select pg_temp.as_user('ad000000-0000-0000-0000-000000000001');
set local role authenticated;
create temp table m on commit drop as select public.admin_dashboard_metrics() as d;
create temp table al on commit drop as select public.admin_audit_log('app_config', null, null, 2) as a;
reset role;
select ok((select (d -> 'users' ->> 'total')::int >= 4 from m), 'the dashboard counts users');
select ok((select d ? 'mrr' and d ? 'revenue_this_month' and d ? 'ai_this_month' and d -> 'signups_by_country' is not null from m), 'and has every section');
select is((select jsonb_array_length(a -> 'entries') from al), 2, 'the audit log pages (limit 2)');
select ok((select (a -> 'entries' -> 0 ->> 'id')::bigint > (a -> 'entries' -> 1 ->> 'id')::bigint from al), 'newest first');

select * from finish();
rollback;
