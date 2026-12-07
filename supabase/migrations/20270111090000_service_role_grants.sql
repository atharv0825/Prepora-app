-- M12-B1 fix: explicit privileges for the API roles, instead of relying on project defaults.
--
-- Supabase projects created before late 2026 (staging) have default privileges that give anon,
-- authenticated and service_role full access to every new table, sequence and function in
-- public. Newer projects (production, created 2026-12-06) give new objects to postgres only.
-- Our migrations always granted anon/authenticated explicitly (RLS decides the rows), but the
-- service role, which every Edge Function uses for server-side work, relied on the old default:
-- on production it could not read profiles, credits or billing tables (reviewer login: 500),
-- nor run 105 of 149 functions.
--
-- This grants the service role what staging already has, and makes the same true for objects
-- created by later migrations. On staging it changes nothing.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant all on sequences to service_role;
alter default privileges for role postgres in schema public grant execute on functions to service_role;

-- These three revoked access from public and anon only, relying on the old default for
-- authenticated (Speaking credit checks run them as the signed-in student).
grant execute on function public.daily_capped_action(text) to authenticated;
grant execute on function public.live_voice_credits(integer) to authenticated;
grant execute on function public.live_voice_credits_for(integer, boolean) to authenticated;
