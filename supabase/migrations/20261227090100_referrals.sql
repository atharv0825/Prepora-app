-- M11.5-C1 / B1: referrals. Each student has a code (prepora.site/r/<code>). A friend who signs up
-- through it is recorded as their referral; once the friend has finished onboarding AND has a first
-- scored practice, both get credits (once per friend), through the credits engine (source 'referral').
--
--   referral_program  the rules (one row): on/off, credits for each side, how long they last,
--                     the monthly cap per referrer. Admins change it (M11.5-A1).
--   referral_codes    one code per student, made the first time they open "Invite friends".
--   referrals         who invited whom, the status (pending → rewarded, or blocked) and what each got.
--
-- Abuse checks: no self-referral; a friend whose email is the same mailbox as the referrer's (Gmail
-- dots and +tags ignored) is blocked; only brand-new accounts can be claimed (within 1 day of
-- sign-up); one referral per friend; over the monthly cap the friend still gets their credits but
-- the referrer doesn't.

-- ── Rules ───────────────────────────────────────────────────────────────────────────────────────
create table public.referral_program (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  referrer_credits integer not null default 20 check (referrer_credits between 0 and 1000),
  invitee_credits integer not null default 10 check (invitee_credits between 0 and 1000),
  credit_days integer not null default 90 check (credit_days between 1 and 3650),
  monthly_cap integer not null default 10 check (monthly_cap between 0 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.referral_program default values;

comment on table public.referral_program is 'M11.5-B1: the referral rules (one row). Everyone signed in can read them; admins change them.';

alter table public.referral_program enable row level security;
create policy "referral_program: signed in reads" on public.referral_program for select to authenticated using (true);
revoke all on table public.referral_program from anon, authenticated;
grant select on table public.referral_program to authenticated;

-- ── Codes ───────────────────────────────────────────────────────────────────────────────────────
create table public.referral_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- 8 characters, no 0/O/1/I so it reads well aloud and in a link.
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);

comment on table public.referral_codes is 'M11.5-B1: each student''s referral code (made by get_my_referral()).';

alter table public.referral_codes enable row level security;
create policy "referral_codes: own" on public.referral_codes for select to authenticated using (user_id = (select auth.uid()));
revoke all on table public.referral_codes from anon, authenticated;
grant select on table public.referral_codes to authenticated;

-- ── Referrals ───────────────────────────────────────────────────────────────────────────────────
create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  invitee_id uuid not null unique references auth.users (id) on delete cascade,
  code text not null,
  status text not null default 'pending' check (status in ('pending', 'rewarded', 'blocked', 'reversed')),
  block_reason text check (block_reason in ('same_person', 'program_off')),
  referrer_credits integer not null default 0 check (referrer_credits >= 0),
  invitee_credits integer not null default 0 check (invitee_credits >= 0),
  -- The referrer was over the monthly cap: the friend got credits, the referrer didn't.
  capped boolean not null default false,
  -- The credit buckets the reward made, so an admin can take the unspent part back (M11.5-A1).
  referrer_bucket_id uuid references public.credit_buckets (id) on delete set null,
  invitee_bucket_id uuid references public.credit_buckets (id) on delete set null,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (referrer_id <> invitee_id),
  check ((status = 'blocked') = (block_reason is not null))
);

create index referrals_referrer_idx on public.referrals (referrer_id, created_at desc);

comment on table public.referrals is
  'M11.5-B1: a friend who signed up with a referral code. Written only by claim_referral() and referral_try_reward(); students see their own through get_my_referral().';

alter table public.referrals enable row level security;
-- No policies: students see only counts, through get_my_referral(); admins through their functions.
revoke all on table public.referrals from anon, authenticated;

-- ── Helpers ─────────────────────────────────────────────────────────────────────────────────────
-- The mailbox behind an address: lower case, "+tag" dropped, and for Gmail the dots too
-- (a.b+x@gmail.com and ab@googlemail.com are the same inbox).
create function public.normalized_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  with parts as (
    select lower(split_part(coalesce(p_email, ''), '@', 1)) as local, lower(split_part(coalesce(p_email, ''), '@', 2)) as domain
  )
  select case
    when domain in ('gmail.com', 'googlemail.com') then replace(split_part(local, '+', 1), '.', '') || '@gmail.com'
    else split_part(local, '+', 1) || '@' || domain
  end
  from parts;
$$;

-- ── The student's own code and how it's going ──────────────────────────────────────────────────
create function public.get_my_referral()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text;
  v_rules public.referral_program;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_rules from public.referral_program;

  select code into v_code from public.referral_codes where user_id = v_user;
  while v_code is null loop
    v_code := (select string_agg(substr(v_alphabet, 1 + floor(random() * 32)::integer, 1), '') from generate_series(1, 8));
    begin
      insert into public.referral_codes (user_id, code) values (v_user, v_code);
    exception when unique_violation then
      select code into v_code from public.referral_codes where user_id = v_user; -- made meanwhile, or the code was taken
    end;
  end loop;

  return jsonb_build_object(
    'code', v_code,
    'enabled', v_rules.enabled,
    'referrer_credits', v_rules.referrer_credits,
    'invitee_credits', v_rules.invitee_credits,
    'credit_days', v_rules.credit_days,
    'joined', (select count(*) from public.referrals r where r.referrer_id = v_user and r.status <> 'blocked'),
    'rewarded', (select count(*) from public.referrals r where r.referrer_id = v_user and r.status = 'rewarded'),
    'credits_earned', (select coalesce(sum(r.referrer_credits), 0) from public.referrals r where r.referrer_id = v_user)
  );
end;
$$;

comment on function public.get_my_referral() is
  'M11.5-B1: the signed-in student''s referral code (made on first call), the rules and their counts: friends joined, rewarded, credits earned.';

revoke all on function public.get_my_referral() from public, anon;
grant execute on function public.get_my_referral() to authenticated;

-- ── A new account claims the code it signed up with ──────────────────────────────────────────
-- Called by the web app's sign-in callback, as the new student. Returns {status}:
--   'pending'   recorded; credits come after onboarding and a first scored practice
--   'blocked'   recorded but never rewarded (same mailbox as the referrer, or the program is off)
--   'invalid'   no such code;  'self'  their own code;  'not_new'  the account is older than a day
--   'already'   they already have a referral
create function public.claim_referral(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_referrer uuid;
  v_code text := upper(trim(coalesce(p_code, '')));
  v_enabled boolean;
  v_created timestamptz;
  v_status text := 'pending';
  v_reason text;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select user_id into v_referrer from public.referral_codes where code = v_code;
  if v_referrer is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_referrer = v_user then
    return jsonb_build_object('status', 'self');
  end if;
  select created_at into v_created from auth.users where id = v_user;
  if v_created < now() - interval '1 day' then
    return jsonb_build_object('status', 'not_new');
  end if;
  if exists (select 1 from public.referrals where invitee_id = v_user) then
    return jsonb_build_object('status', 'already');
  end if;

  select enabled into v_enabled from public.referral_program;
  if not v_enabled then
    v_status := 'blocked';
    v_reason := 'program_off';
  elsif public.normalized_email((select email from auth.users where id = v_user))
        = public.normalized_email((select email from auth.users where id = v_referrer)) then
    v_status := 'blocked';
    v_reason := 'same_person';
  end if;

  insert into public.referrals (referrer_id, invitee_id, code, status, block_reason)
  values (v_referrer, v_user, v_code, v_status, v_reason)
  on conflict (invitee_id) do nothing;
  return jsonb_build_object('status', v_status);
end;
$$;

comment on function public.claim_referral(text) is
  'M11.5-B1: records that the signed-in, brand-new student signed up with a referral code. Returns {status}.';

revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- ── The reward ──────────────────────────────────────────────────────────────────────────────────
-- Once the friend has finished onboarding and has a scored practice: credits to both, once.
-- Returns true when it rewarded now. Safe to call any number of times (the row is locked and must
-- still be pending).
create function public.referral_try_reward(p_invitee uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ref public.referrals;
  v_rules public.referral_program;
  v_capped boolean;
  v_expires timestamptz;
  v_referrer_bucket uuid;
  v_invitee_bucket uuid;
begin
  select * into v_ref from public.referrals where invitee_id = p_invitee and status = 'pending' for update;
  if not found then
    return false;
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_invitee and p.test_type is not null and p.target_band is not null) then
    return false;
  end if;
  if not (exists (select 1 from public.test_attempts where user_id = p_invitee)
          or exists (select 1 from public.writing_submissions where user_id = p_invitee)
          or exists (select 1 from public.speaking_responses where user_id = p_invitee)) then
    return false;
  end if;

  select * into v_rules from public.referral_program;
  v_expires := now() + make_interval(days => v_rules.credit_days);
  v_capped := (select count(*) from public.referrals r
               where r.referrer_id = v_ref.referrer_id and r.status = 'rewarded' and not r.capped
                 and r.rewarded_at >= date_trunc('month', now())) >= v_rules.monthly_cap;

  if v_rules.invitee_credits > 0 then
    v_invitee_bucket := public.grant_credits(p_invitee, 'referral', v_rules.invitee_credits, v_expires);
  end if;
  if v_rules.referrer_credits > 0 and not v_capped then
    v_referrer_bucket := public.grant_credits(v_ref.referrer_id, 'referral', v_rules.referrer_credits, v_expires);
  end if;

  update public.referrals
  set status = 'rewarded', rewarded_at = now(), capped = v_capped,
      referrer_bucket_id = v_referrer_bucket, invitee_bucket_id = v_invitee_bucket,
      invitee_credits = v_rules.invitee_credits,
      referrer_credits = case when v_capped then 0 else v_rules.referrer_credits end
  where id = v_ref.id;
  return true;
end;
$$;

comment on function public.referral_try_reward(uuid) is
  'M11.5-B1: rewards a pending referral once the friend has onboarded and has a scored practice. Server only (triggers).';

revoke all on function public.referral_try_reward(uuid) from public, anon, authenticated;
grant execute on function public.referral_try_reward(uuid) to service_role;

-- Runs after a scored practice is saved, and after onboarding answers change. Never lets a referral
-- problem break the save itself.
create function public.referral_after_practice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if tg_table_name = 'profiles' then
    v_user := new.id;
  else
    v_user := new.user_id;
  end if;
  if exists (select 1 from public.referrals where invitee_id = v_user and status = 'pending') then
    begin
      perform public.referral_try_reward(v_user);
    exception when others then
      raise warning 'referral reward for % failed: %', v_user, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

revoke all on function public.referral_after_practice() from public, anon, authenticated;

create trigger referral_reward after insert on public.test_attempts for each row execute function public.referral_after_practice();
create trigger referral_reward after insert on public.writing_submissions for each row execute function public.referral_after_practice();
create trigger referral_reward after insert on public.speaking_responses for each row execute function public.referral_after_practice();
create trigger referral_reward after update of test_type, target_band on public.profiles for each row execute function public.referral_after_practice();
