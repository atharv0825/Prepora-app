-- M11-B1: account deletion and data export.
--
-- Deletion (the delete-account Edge Function, in this order):
--   1. Running plans are stopped at Razorpay / Paddle so nothing charges again.
--   2. account_delete_prepare(user): payment records are kept but anonymised (below), and the
--      user's waitlist entry (their email) is removed.
--   3. Their files go: speaking-audio/{user_id}/… and writing-photos/{user_id}/….
--   4. The auth user is deleted. Everything else of theirs goes with it (on delete cascade):
--      profile, test attempts, Writing submissions, Speaking sessions and answers, mock tests,
--      study plans, credits and their history, usage counters.
--
-- Kept, anonymised (accounting, tax, chargebacks): subscriptions, billing_grants (each paid
-- grant: amount, currency, provider payment id), billing_checkouts (which provider order was
-- ours) and payment_events (the providers' webhooks). Their user_id becomes null (on delete set
-- null, below) and the webhook payloads lose names, emails, phone numbers, addresses and notes
-- (scrub_personal_data). ai_usage already keeps its rows without the user (costs, M11-B5).
--
-- Export: export_my_data() returns everything stored about the signed-in user as one JSON
-- document (the app offers it as a download, M11-F5). File paths are listed; the files
-- themselves are the user's own and readable in the app.

-- ── Payment records outlive the account ──────────────────────────────────────────────────────
alter table public.subscriptions alter column user_id drop not null;
alter table public.subscriptions drop constraint subscriptions_user_id_fkey;
alter table public.subscriptions
  add constraint subscriptions_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null;

alter table public.billing_grants alter column user_id drop not null;
alter table public.billing_grants drop constraint billing_grants_user_id_fkey;
alter table public.billing_grants
  add constraint billing_grants_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null;

alter table public.billing_checkouts alter column user_id drop not null;
alter table public.billing_checkouts drop constraint billing_checkouts_user_id_fkey;
alter table public.billing_checkouts
  add constraint billing_checkouts_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null;

comment on column public.subscriptions.user_id is 'The student; null once their account is deleted (the record is kept, anonymised, M11-B1).';
comment on column public.billing_grants.user_id is 'The student; null once their account is deleted (the record is kept, anonymised, M11-B1).';
comment on column public.billing_checkouts.user_id is 'The student; null once their account is deleted (the record is kept, anonymised, M11-B1).';

-- ── Personal details out of a JSON document ──────────────────────────────────────────────────
-- Removes, at any depth, the keys that carry who someone is: names, emails, phone numbers,
-- addresses, IP addresses, free-form notes (ours carry the user id) and payment-method holder
-- details. Amounts, currencies, ids, statuses and dates stay.
create function public.scrub_personal_data(p_doc jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case jsonb_typeof(p_doc)
    when 'object' then coalesce((
      select jsonb_object_agg(k, public.scrub_personal_data(v))
      from jsonb_each(p_doc) as e(k, v)
      where lower(k) not in (
        'email', 'emails', 'customer_email', 'contact', 'phone', 'phone_number', 'mobile',
        'name', 'first_name', 'last_name', 'full_name', 'customer_name', 'business_name',
        'address', 'addresses', 'billing_address', 'shipping_address', 'address_line1', 'address_line2',
        'first_line', 'second_line', 'city', 'region', 'postal_code', 'zip', 'state',
        'ip', 'ip_address', 'customer_ip', 'notes', 'custom_data', 'description',
        'vpa', 'upi', 'bank_account', 'card_holder', 'cardholder_name', 'tax_identifier', 'gstin'
      )
    ), '{}'::jsonb)
    when 'array' then coalesce((select jsonb_agg(public.scrub_personal_data(v)) from jsonb_array_elements(p_doc) as a(v)), '[]'::jsonb)
    else p_doc
  end;
$$;

comment on function public.scrub_personal_data(jsonb) is
  'Removes names, emails, phone numbers, addresses, IPs, notes and similar keys at any depth (M11-B1: payment records kept after an account is deleted).';

revoke all on function public.scrub_personal_data(jsonb) from public, anon, authenticated;
grant execute on function public.scrub_personal_data(jsonb) to service_role;

-- ── Before the auth user is deleted ──────────────────────────────────────────────────────────
-- Ends the user's plans that are still running here (the Edge Function has already stopped any
-- renewal at the provider), anonymises their payment webhooks and removes their waitlist entry.
-- Safe to run twice. The payment tables' user_id is cleared by the delete itself (on delete set null).
create function public.account_delete_prepare(p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_events integer;
  v_waitlist integer;
  v_plans integer;
begin
  select u.email into v_email from auth.users u where u.id = p_user_id;
  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found');
  end if;

  -- Kept records shouldn't look like live plans (admin reports, MRR).
  update public.subscriptions s
  set status = 'cancelled',
      cancelled_at = coalesce(s.cancelled_at, now()),
      cancel_at_period_end = false,
      current_period_end = greatest(least(s.current_period_end, now()), s.current_period_start + interval '1 second'),
      scheduled_price_id = null
  where s.user_id = p_user_id and s.status in ('active', 'past_due');
  get diagnostics v_plans = row_count;

  update public.payment_events e
  set payload = public.scrub_personal_data(e.payload)
  where e.user_id = p_user_id
     or e.subscription_id in (select s.id from public.subscriptions s where s.user_id = p_user_id);
  get diagnostics v_events = row_count;

  delete from public.waitlist w
  where w.user_id = p_user_id or (v_email is not null and lower(w.email) = lower(v_email));
  get diagnostics v_waitlist = row_count;

  return jsonb_build_object('ok', true, 'status', 'prepared', 'plans_ended', v_plans, 'payment_events_scrubbed', v_events, 'waitlist_removed', v_waitlist);
end;
$$;

comment on function public.account_delete_prepare(uuid) is
  'M11-B1: ends a user''s running plans, anonymises their payment webhooks and removes their waitlist entry before their auth user is deleted (delete-account). Service role only.';

revoke all on function public.account_delete_prepare(uuid) from public, anon, authenticated;
grant execute on function public.account_delete_prepare(uuid) to service_role;

-- ── Export: everything stored about the signed-in user ────────────────────────────────────────
create function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'format', 'prepora-export-v1',
    'exported_at', now(),
    'account', (
      select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
      from auth.users u where u.id = v_user
    ),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_user),
    'reading_and_listening_attempts', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.created_at) from public.test_attempts t where t.user_id = v_user), '[]'::jsonb),
    'writing_submissions', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.created_at) from public.writing_submissions w where w.user_id = v_user), '[]'::jsonb),
    'speaking_sessions', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.started_at) from public.speaking_sessions s where s.user_id = v_user), '[]'::jsonb),
    'speaking_responses', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at) from public.speaking_responses r where r.user_id = v_user), '[]'::jsonb),
    'mock_tests', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.started_at) from public.mock_tests m where m.user_id = v_user), '[]'::jsonb),
    'study_plans', coalesce((
      select jsonb_agg(to_jsonb(sp) || jsonb_build_object('picks', coalesce((
        select jsonb_agg(to_jsonb(k) order by k.day, k.order_no) from public.user_study_plan_picks k where k.plan_id = sp.id), '[]'::jsonb)))
      from public.user_study_plans sp where sp.user_id = v_user), '[]'::jsonb),
    'credits', jsonb_build_object(
      'balance', public.credit_balance(v_user),
      'grants', coalesce((
        select jsonb_agg(to_jsonb(b) order by b.created_at) from public.credit_buckets b where b.user_id = v_user), '[]'::jsonb),
      'history', coalesce((
        select jsonb_agg(to_jsonb(l) order by l.id) from public.credit_ledger l where l.user_id = v_user), '[]'::jsonb)
    ),
    'usage', jsonb_build_object(
      'monthly_tests', coalesce((
        select jsonb_agg(to_jsonb(a)) from public.usage_allowance a where a.user_id = v_user), '[]'::jsonb),
      'daily_tests', coalesce((
        select jsonb_agg(to_jsonb(d)) from public.daily_test_usage d where d.user_id = v_user), '[]'::jsonb)
    ),
    'payments', jsonb_build_object(
      'plans', coalesce((
        select jsonb_agg(to_jsonb(s) order by s.created_at) from public.subscriptions s where s.user_id = v_user), '[]'::jsonb),
      'purchases', coalesce((
        select jsonb_agg(to_jsonb(g) order by g.created_at) from public.billing_grants g where g.user_id = v_user), '[]'::jsonb)
    ),
    'files', jsonb_build_object(
      'speaking_audio', coalesce((
        select jsonb_agg(o.name order by o.name) from storage.objects o
        where o.bucket_id = 'speaking-audio' and o.name like v_user::text || '/%'), '[]'::jsonb),
      'writing_photos', coalesce((
        select jsonb_agg(o.name order by o.name) from storage.objects o
        where o.bucket_id = 'writing-photos' and o.name like v_user::text || '/%'), '[]'::jsonb)
    )
  );
end;
$$;

comment on function public.export_my_data() is
  'M11-B1: everything stored about the signed-in user as one JSON document (the app offers it as a download).';

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
