-- M11-B4: security review guards. Fail as soon as a migration breaks one of these rules:
--   * every table in public has row level security;
--   * a table without policies grants nothing to anon / authenticated;
--   * every SECURITY DEFINER function pins its search_path;
--   * signed-out visitors (anon) can run only the definer functions meant for them;
--   * every definer function a signed-in user can run checks who's calling (auth.uid(), is_admin(),
--     is_staff()), apart from the listed exceptions;
--   * students' own files are in private buckets.
begin;
select plan(7);

select is(
  array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity order by 1),
  array[]::text[], 'every public table has RLS on');

select is(
  array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
          and (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE'))
        order by 1),
  array[]::text[], 'tables without policies grant nothing to anon or authenticated');

select is(
  array(select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
        order by 1),
  array[]::text[], 'every SECURITY DEFINER function pins search_path');

select is(
  array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1),
  array['get_app_config', 'join_waitlist'], 'signed-out visitors can run only get_app_config (banner, maintenance) and join_waitlist (the waitlist form) with elevated rights');

-- Definer functions a student can call must check the caller. Exceptions, each reviewed:
--   join_waitlist: public form; validates input and never says whether an email exists.
--   get_app_config: public config (maintenance, banner, beta mode); returns nothing per user.
select is(
  array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE')
          and p.prosrc !~ 'auth\.uid\(\)|is_admin\(\)|is_staff\(\)'
          and p.proname not in ('join_waitlist', 'get_app_config')
        order by 1),
  array[]::text[], 'every definer function students can call checks who is calling');

select is(
  array(select id::text from storage.buckets where id in ('speaking-audio', 'writing-photos') and public order by 1),
  array[]::text[], 'recordings and handwriting photos are in private buckets');

select is(
  array(select id::text from storage.buckets where public order by 1),
  array['listening-images', 'writing-images'], 'only published question images are public');

select * from finish();
rollback;
