-- M11.5-C1 / B2 / A1: promo codes, and the admin side of promo codes and referrals.
--
--   promo_codes        a code and what it gives:
--                        kind 'credits'  credits (a bucket with an expiry), redeemed in the app
--                        kind 'percent'  a percentage off at checkout   (applied by create-checkout, M11.5-B3)
--                        kind 'fixed'    an amount off at checkout, in one currency  (M11.5-B3)
--                      where it applies (product kinds, plans, countries), when (start, end), how often
--                      (in total, per student) and whether it's active.
--   promo_redemptions  each use: who, when, what it gave (credits) or saved (checkout), the order.
--
-- redeem_promo_code(code) (students): credits codes only; checks everything and is safe to repeat.
-- Admin functions (admins only, audited): list / save / pause promo codes; the referral rules; the
-- referral list; reversing a referral reward (the unspent credits are taken back).

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{2,29}$'),
  description text not null default '' check (char_length(description) <= 200),
  kind text not null check (kind in ('credits', 'percent', 'fixed')),
  credits integer check (credits between 1 and 10000),
  credit_days integer check (credit_days between 1 and 3650),
  percent_off integer check (percent_off between 1 and 100),
  amount_off_minor integer check (amount_off_minor > 0),
  currency char(3) check (currency ~ '^[A-Z]{3}$'),
  -- Checkout codes: which product kinds and plans (null = all). Countries for every kind (null = all).
  product_kinds text[] check (product_kinds <@ array['subscription', 'exam_pack', 'topup']),
  plan_ids text[],
  countries text[] check (countries is null or array_position(countries, null) is null),
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer check (max_uses > 0),
  max_per_user integer not null default 1 check (max_per_user between 1 and 100),
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (kind <> 'credits' or (credits is not null and credit_days is not null and percent_off is null and amount_off_minor is null)),
  check (kind <> 'percent' or (percent_off is not null and credits is null and amount_off_minor is null)),
  check (kind <> 'fixed' or (amount_off_minor is not null and currency is not null and credits is null and percent_off is null))
);

comment on table public.promo_codes is 'M11.5: promo codes (credits, or a discount at checkout). Managed by admins; students redeem through redeem_promo_code().';

create table public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.promo_codes (id) on delete restrict,
  -- Kept (anonymised) when the account is deleted, like payment records.
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('credits', 'percent', 'fixed')),
  credits_granted integer not null default 0 check (credits_granted >= 0),
  bucket_id uuid references public.credit_buckets (id) on delete set null,
  -- Checkout codes: the provider order and what it saved.
  order_ref text check (char_length(order_ref) <= 100),
  amount_saved_minor integer check (amount_saved_minor >= 0),
  currency char(3) check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);

create index promo_redemptions_promo_idx on public.promo_redemptions (promo_id, created_at desc);
create index promo_redemptions_user_idx on public.promo_redemptions (user_id, promo_id);

comment on table public.promo_redemptions is 'M11.5: every use of a promo code. Written only by server functions.';

alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
-- No policies: students go through redeem_promo_code(), admins through admin_* functions.
revoke all on table public.promo_codes from anon, authenticated;
revoke all on table public.promo_redemptions from anon, authenticated;

-- ── Can this student use this code now? (shared by redeeming and checkout) ──────────────────────
-- Returns null when they can, else the reason: invalid, paused, not_started, expired, used_up,
-- already_used, not_in_country. Locks nothing; callers that use the code lock the row first.
create function public.promo_code_problem(p_promo public.promo_codes, p_user_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_country text;
begin
  if p_promo.id is null then return 'invalid'; end if;
  if not p_promo.active then return 'paused'; end if;
  if p_promo.starts_at is not null and now() < p_promo.starts_at then return 'not_started'; end if;
  if p_promo.ends_at is not null and now() >= p_promo.ends_at then return 'expired'; end if;
  if p_promo.max_uses is not null
     and (select count(*) from public.promo_redemptions r where r.promo_id = p_promo.id) >= p_promo.max_uses then
    return 'used_up';
  end if;
  if (select count(*) from public.promo_redemptions r where r.promo_id = p_promo.id and r.user_id = p_user_id) >= p_promo.max_per_user then
    return 'already_used';
  end if;
  if p_promo.countries is not null then
    select country_code into v_country from public.profiles where id = p_user_id;
    if v_country is null or not (v_country = any (p_promo.countries)) then return 'not_in_country'; end if;
  end if;
  return null;
end;
$$;

revoke all on function public.promo_code_problem(public.promo_codes, uuid) from public, anon, authenticated;

-- ── Students: redeem a credits code ─────────────────────────────────────────────────────────────
-- Returns {status: 'redeemed', credits, expires_at} or {status: <reason>}; 'checkout_only' for a
-- discount code (it's entered at checkout instead).
create function public.redeem_promo_code(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_promo public.promo_codes;
  v_problem text;
  v_expires timestamptz;
  v_bucket uuid;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_promo from public.promo_codes where code = upper(trim(coalesce(p_code, ''))) for update;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_promo.kind <> 'credits' then
    return jsonb_build_object('status', 'checkout_only');
  end if;
  v_problem := public.promo_code_problem(v_promo, v_user);
  if v_problem is not null then
    return jsonb_build_object('status', v_problem);
  end if;

  v_expires := now() + make_interval(days => v_promo.credit_days);
  v_bucket := public.grant_credits(v_user, 'promo', v_promo.credits, v_expires);
  insert into public.promo_redemptions (promo_id, user_id, kind, credits_granted, bucket_id)
  values (v_promo.id, v_user, 'credits', v_promo.credits, v_bucket);
  return jsonb_build_object('status', 'redeemed', 'credits', v_promo.credits, 'expires_at', v_expires);
end;
$$;

comment on function public.redeem_promo_code(text) is
  'M11.5-B2: the signed-in student redeems a credits promo code. Returns {status, credits?, expires_at?}.';

revoke all on function public.redeem_promo_code(text) from public, anon;
grant execute on function public.redeem_promo_code(text) to authenticated;

-- ── Admin: promo codes ──────────────────────────────────────────────────────────────────────────
create function public.admin_list_promo_codes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'uses', (select count(*) from public.promo_redemptions r where r.promo_id = p.id),
      'credits_granted', (select coalesce(sum(r.credits_granted), 0) from public.promo_redemptions r where r.promo_id = p.id),
      'saved', (select coalesce(jsonb_object_agg(x.currency, x.saved), '{}'::jsonb) from (
        select r.currency, sum(r.amount_saved_minor) as saved from public.promo_redemptions r
        where r.promo_id = p.id and r.currency is not null group by r.currency) x)
    ) order by p.created_at desc)
    from public.promo_codes p
  ), '[]'::jsonb);
end;
$$;

-- Creates (no id) or updates a code. p jsonb: the promo_codes columns an admin may set.
create function public.admin_save_promo_code(p jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_before jsonb;
  v_row public.promo_codes;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  if v_id is null then
    insert into public.promo_codes (code, description, kind, credits, credit_days, percent_off, amount_off_minor, currency,
                                    product_kinds, plan_ids, countries, starts_at, ends_at, max_uses, max_per_user, active, created_by)
    values (upper(trim(p ->> 'code')), coalesce(p ->> 'description', ''), p ->> 'kind',
            (p ->> 'credits')::integer, (p ->> 'credit_days')::integer, (p ->> 'percent_off')::integer,
            (p ->> 'amount_off_minor')::integer, nullif(upper(p ->> 'currency'), ''),
            (select array_agg(x) from jsonb_array_elements_text(nullif(p -> 'product_kinds', 'null'::jsonb)) x),
            (select array_agg(x) from jsonb_array_elements_text(nullif(p -> 'plan_ids', 'null'::jsonb)) x),
            (select array_agg(upper(x)) from jsonb_array_elements_text(nullif(p -> 'countries', 'null'::jsonb)) x),
            (p ->> 'starts_at')::timestamptz, (p ->> 'ends_at')::timestamptz, (p ->> 'max_uses')::integer,
            coalesce((p ->> 'max_per_user')::integer, 1), coalesce((p ->> 'active')::boolean, true), auth.uid())
    returning * into v_row;
    perform public.write_audit('promo_code.create', 'promo_code', v_row.id::text, to_jsonb(v_row));
  else
    select to_jsonb(c) into v_before from public.promo_codes c where c.id = v_id for update;
    if v_before is null then raise exception 'no such promo code' using errcode = 'P0002'; end if;
    -- Once used, what a code gives can't change (the code and kind stay; limits and dates can).
    if exists (select 1 from public.promo_redemptions r where r.promo_id = v_id)
       and (upper(trim(p ->> 'code')) is distinct from v_before ->> 'code' or (p ->> 'kind') is distinct from v_before ->> 'kind') then
      raise exception 'a used promo code keeps its code and kind' using errcode = '22023';
    end if;
    update public.promo_codes set
      code = upper(trim(p ->> 'code')), description = coalesce(p ->> 'description', ''), kind = p ->> 'kind',
      credits = (p ->> 'credits')::integer, credit_days = (p ->> 'credit_days')::integer, percent_off = (p ->> 'percent_off')::integer,
      amount_off_minor = (p ->> 'amount_off_minor')::integer, currency = nullif(upper(p ->> 'currency'), ''),
      product_kinds = (select array_agg(x) from jsonb_array_elements_text(nullif(p -> 'product_kinds', 'null'::jsonb)) x),
      plan_ids = (select array_agg(x) from jsonb_array_elements_text(nullif(p -> 'plan_ids', 'null'::jsonb)) x),
      countries = (select array_agg(upper(x)) from jsonb_array_elements_text(nullif(p -> 'countries', 'null'::jsonb)) x),
      starts_at = (p ->> 'starts_at')::timestamptz, ends_at = (p ->> 'ends_at')::timestamptz,
      max_uses = (p ->> 'max_uses')::integer, max_per_user = coalesce((p ->> 'max_per_user')::integer, 1),
      active = coalesce((p ->> 'active')::boolean, true), updated_at = now()
    where id = v_id returning * into v_row;
    perform public.write_audit('promo_code.update', 'promo_code', v_id::text, public.jsonb_changes(v_before, to_jsonb(v_row)));
  end if;
  return v_row.id;
end;
$$;

create function public.admin_set_promo_active(p_id uuid, p_active boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  update public.promo_codes set active = p_active, updated_at = now() where id = p_id;
  if not found then raise exception 'no such promo code' using errcode = 'P0002'; end if;
  perform public.write_audit(case when p_active then 'promo_code.resume' else 'promo_code.pause' end, 'promo_code', p_id::text, '{}'::jsonb);
end;
$$;

-- ── Admin: referrals ────────────────────────────────────────────────────────────────────────────
create function public.admin_update_referral_program(p jsonb)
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
    updated_at = now();
  v_after := (select to_jsonb(r) from public.referral_program r);
  perform public.write_audit('referral_program.update', 'referral_program', 'rules', public.jsonb_changes(v_before, v_after));
end;
$$;

-- The latest referrals with both emails, newest first. A friend flagged 'blocked' (same mailbox) is
-- the abuse signal; 'capped' means the referrer hit the monthly cap.
create function public.admin_list_referrals(p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select r.id, r.code, r.status, r.block_reason, r.capped, r.referrer_credits, r.invitee_credits, r.created_at, r.rewarded_at,
             r.referrer_id, ru.email as referrer_email, r.invitee_id, iu.email as invitee_email,
             (select count(*) from public.referrals r2 where r2.referrer_id = r.referrer_id) as referrer_total
      from public.referrals r
      left join auth.users ru on ru.id = r.referrer_id
      left join auth.users iu on iu.id = r.invitee_id
      order by r.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 500)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Takes back a referral reward: what's left of both credit buckets goes (spent credits stay spent),
-- ledger 'admin_adjust', audited with the note.
create function public.admin_reverse_referral(p_id uuid, p_note text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ref public.referrals;
  v_taken integer := 0;
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then raise exception 'a note is required' using errcode = '22023'; end if;
  select * into v_ref from public.referrals where id = p_id for update;
  if not found then raise exception 'no such referral' using errcode = 'P0002'; end if;
  if v_ref.status <> 'rewarded' then
    return jsonb_build_object('status', 'not_rewarded');
  end if;

  with b as (
    select id, user_id, remaining from public.credit_buckets
    where id in (v_ref.referrer_bucket_id, v_ref.invitee_bucket_id) and remaining > 0
    for update
  ),
  taken as (
    update public.credit_buckets c set remaining = 0 from b where c.id = b.id
    returning b.id, b.user_id, b.remaining
  ),
  logged as (
    insert into public.credit_ledger (user_id, bucket_id, delta, reason)
    select t.user_id, t.id, -t.remaining, 'admin_adjust' from taken t
    returning -delta as amount
  )
  select coalesce(sum(amount), 0)::integer into v_taken from logged;

  update public.referrals set status = 'reversed' where id = p_id;
  perform public.write_audit('referral.reverse', 'referral', p_id::text,
    jsonb_build_object('note', trim(p_note), 'credits_taken_back', v_taken, 'referrer_id', v_ref.referrer_id, 'invitee_id', v_ref.invitee_id));
  return jsonb_build_object('status', 'reversed', 'credits_taken_back', v_taken);
end;
$$;

revoke all on function public.admin_list_promo_codes() from public, anon;
revoke all on function public.admin_save_promo_code(jsonb) from public, anon;
revoke all on function public.admin_set_promo_active(uuid, boolean) from public, anon;
revoke all on function public.admin_update_referral_program(jsonb) from public, anon;
revoke all on function public.admin_list_referrals(integer) from public, anon;
revoke all on function public.admin_reverse_referral(uuid, text) from public, anon;
grant execute on function public.admin_list_promo_codes() to authenticated;
grant execute on function public.admin_save_promo_code(jsonb) to authenticated;
grant execute on function public.admin_set_promo_active(uuid, boolean) to authenticated;
grant execute on function public.admin_update_referral_program(jsonb) to authenticated;
grant execute on function public.admin_list_referrals(integer) to authenticated;
grant execute on function public.admin_reverse_referral(uuid, text) to authenticated;
