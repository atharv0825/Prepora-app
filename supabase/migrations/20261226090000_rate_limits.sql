-- M11-B2: per-user request limits on the functions that call AI (and a few other costly ones).
-- Credits already cap how much a student can spend; this stops one account (or a stolen session,
-- or a buggy client) from hammering the AI APIs with requests, including ones that fail.
--
-- Fixed windows per user and function: a per-minute and a per-hour count. The Edge Function
-- handler calls rate_limit_hit() right after sign-in and before any credits or AI calls; over a
-- limit, the request is refused with 429 rate_limited. IP-based limits (signed out traffic, the
-- whole site) are Cloudflare rules, set in the dashboard.

create table public.rate_limit_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 60),
  window_seconds integer not null check (window_seconds in (60, 3600)),
  window_start timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  primary key (user_id, key, window_seconds, window_start)
);

comment on table public.rate_limit_counters is
  'M11-B2: requests per user, function and fixed window (minute, hour). Written only by rate_limit_hit(); old windows are removed hourly.';

alter table public.rate_limit_counters enable row level security;
-- No policies: only the service role (through rate_limit_hit) touches it.
revoke all on table public.rate_limit_counters from public, anon, authenticated;

-- Counts one request and says whether it may go ahead. Atomic: concurrent requests each get their
-- own count (insert … on conflict … do update … returning). A refused request still counts, so
-- retrying in a loop doesn't get through faster.
create function public.rate_limit_hit(p_user_id uuid, p_key text, p_per_minute integer, p_per_hour integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_minute timestamptz := date_trunc('minute', v_now);
  v_hour timestamptz := date_trunc('hour', v_now);
  v_min_hits integer;
  v_hour_hits integer;
begin
  insert into public.rate_limit_counters (user_id, key, window_seconds, window_start, hits)
  values (p_user_id, p_key, 60, v_minute, 1)
  on conflict (user_id, key, window_seconds, window_start) do update set hits = public.rate_limit_counters.hits + 1
  returning hits into v_min_hits;

  insert into public.rate_limit_counters (user_id, key, window_seconds, window_start, hits)
  values (p_user_id, p_key, 3600, v_hour, 1)
  on conflict (user_id, key, window_seconds, window_start) do update set hits = public.rate_limit_counters.hits + 1
  returning hits into v_hour_hits;

  if p_per_minute is not null and v_min_hits > p_per_minute then
    return jsonb_build_object('allowed', false, 'limit', 'minute', 'retry_after', ceil(extract(epoch from (v_minute + interval '1 minute' - v_now)))::integer);
  end if;
  if p_per_hour is not null and v_hour_hits > p_per_hour then
    return jsonb_build_object('allowed', false, 'limit', 'hour', 'retry_after', ceil(extract(epoch from (v_hour + interval '1 hour' - v_now)))::integer);
  end if;
  return jsonb_build_object('allowed', true);
end;
$$;

comment on function public.rate_limit_hit(uuid, text, integer, integer) is
  'M11-B2: counts one request of a user to a function and returns {allowed, limit, retry_after}. Service role only.';

revoke all on function public.rate_limit_hit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(uuid, text, integer, integer) to service_role;

-- Old windows go every hour (anything older than 2 hours can't matter any more).
create function public.rate_limit_cleanup()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.rate_limit_counters where window_start < now() - interval '2 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.rate_limit_cleanup() from public, anon, authenticated;
grant execute on function public.rate_limit_cleanup() to service_role;

select cron.schedule('prepora-rate-limit-cleanup', '41 * * * *', 'select public.rate_limit_cleanup()');
