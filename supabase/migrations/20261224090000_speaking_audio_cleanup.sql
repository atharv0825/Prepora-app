-- M11-B3: raw Speaking recordings are deleted 30 days after they were made (plan §2.6). Transcripts,
-- scores and feedback stay; only the audio files go, and the answers' audio_paths are emptied.
--
-- Files can only be deleted through the Storage API (a direct DELETE on storage.objects is
-- blocked), so the work is split:
--   * these functions find the expired recordings and empty the paths (service role only);
--   * the cleanup-speaking-audio Edge Function deletes the files through the Storage API;
--   * pg_cron calls that function once a day through pg_net, with the address and a shared secret
--     taken from Supabase Vault. Until both Vault secrets exist (set once per environment, see
--     the function's header), the daily job does nothing.

create extension if not exists pg_net with schema extensions;

-- How long recordings are kept.
create function public.speaking_audio_retention()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '30 days' $$;

-- Recordings older than the retention period: file paths in the speaking-audio bucket, oldest
-- first. Includes files that were never attached to a scored answer (an upload that wasn't sent).
create function public.speaking_audio_expired(p_limit integer default 1000)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'speaking-audio'
    and o.created_at < now() - public.speaking_audio_retention()
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
$$;

-- Empties audio_paths on answers older than the retention period (their files are expired too).
-- Returns how many answers changed.
create function public.speaking_audio_clear_expired()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.speaking_responses r
  set audio_paths = '{}'
  where r.created_at < now() - public.speaking_audio_retention()
    and cardinality(r.audio_paths) > 0;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.speaking_audio_expired(integer) is
  'M11-B3: speaking-audio files older than speaking_audio_retention(), oldest first (at most 1000). Service role only.';
comment on function public.speaking_audio_clear_expired() is
  'M11-B3: empties audio_paths on answers older than speaking_audio_retention(). Service role only.';

revoke all on function public.speaking_audio_expired(integer) from public, anon, authenticated;
revoke all on function public.speaking_audio_clear_expired() from public, anon, authenticated;
grant execute on function public.speaking_audio_expired(integer) to service_role;
grant execute on function public.speaking_audio_clear_expired() to service_role;

-- ── The daily trigger ─────────────────────────────────────────────────────────────────────────
-- Calls the Edge Function. Needs two Vault secrets in each environment:
--   project_url                   https://<project-ref>.supabase.co
--   speaking_audio_cleanup_secret the same value as the function's SPEAKING_AUDIO_CLEANUP_SECRET
-- Without them it returns 'not_configured' and calls nothing.
create function public.run_speaking_audio_cleanup()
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
    url := rtrim(v_url, '/') || '/functions/v1/cleanup-speaking-audio',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cleanup-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  return 'requested';
end;
$$;

comment on function public.run_speaking_audio_cleanup() is
  'Daily (pg_cron): asks the cleanup-speaking-audio Edge Function to delete recordings older than 30 days (M11-B3).';

revoke all on function public.run_speaking_audio_cleanup() from public, anon, authenticated;
grant execute on function public.run_speaking_audio_cleanup() to service_role;

-- Daily at 03:17 UTC. cron.schedule with an existing name replaces that job, so re-running is safe.
select cron.schedule('prepora-speaking-audio-cleanup', '17 3 * * *', 'select public.run_speaking_audio_cleanup()');
