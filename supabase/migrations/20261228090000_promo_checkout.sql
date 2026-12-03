-- M11.5-B3: discount codes at checkout. Decided rules: a discount code (percent or fixed amount off)
-- applies to ONE-TIME purchases only, exam packs and top-ups, never monthly plans; the only floor is
-- the payment provider's minimum, and a price that falls below it is granted free instead.
--
--   promo_quote(user, code, price)     what a code does to a price: the discount, the final amount,
--                                      whether it's free, or why it can't be used. Read-only.
--   quote_promo_code(code, price)      the same for the signed-in student (the checkout preview).
--   promo_reserve(user, code, price)   create-checkout: locks the code, checks it again and holds one
--                                      use ('reserved'); the order is then made for the final amount
--                                      (Razorpay order / Paddle one-time transaction at our amount).
--   promo_mark_paid(...)               billing-webhook, after the purchase was granted: the use
--                                      counts as 'paid', with what was really saved.
--   promo_grant_free(user, code, price) below the provider minimum: the exam pack or top-up is
--                                      granted at once (provider 'manual', amount 0), no checkout.
-- A reservation that is never paid stops counting towards the limits after an hour.

alter table public.promo_redemptions
  add column status text not null default 'paid' check (status in ('reserved', 'paid')),
  add column price_id text references public.prices (id) on update cascade on delete set null,
  add column list_amount_minor integer check (list_amount_minor >= 0);

comment on column public.promo_redemptions.status is
  'M11.5-B3: reserved = a checkout was opened with the code; paid = the purchase went through (or a credits code was redeemed).';

-- Uses count when paid, or reserved within the last hour (a checkout still being paid).
create or replace function public.promo_code_problem(p_promo public.promo_codes, p_user_id uuid)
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
     and (select count(*) from public.promo_redemptions r
          where r.promo_id = p_promo.id and (r.status = 'paid' or r.created_at > now() - interval '1 hour')) >= p_promo.max_uses then
    return 'used_up';
  end if;
  if (select count(*) from public.promo_redemptions r
      where r.promo_id = p_promo.id and r.user_id = p_user_id and (r.status = 'paid' or r.created_at > now() - interval '1 hour')) >= p_promo.max_per_user then
    return 'already_used';
  end if;
  if p_promo.countries is not null then
    select country_code into v_country from public.profiles where id = p_user_id;
    if v_country is null or not (v_country = any (p_promo.countries)) then return 'not_in_country'; end if;
  end if;
  return null;
end;
$$;

-- The provider's smallest charge in a currency (Razorpay ₹1; Paddle about 0.70 in USD and similar).
create function public.provider_minimum_minor(p_currency text)
returns integer
language sql
immutable
set search_path = ''
as $$ select case upper(p_currency) when 'INR' then 100 else 70 end $$;

-- ── What a code does to a price ───────────────────────────────────────────────────────────────────
-- {status: 'ok', promo_id, code, price_id, currency, amount_minor, discount_minor, final_minor, free}
-- or {status: <reason>}: the promo_code_problem reasons, plus 'credits_code' (redeem it on the Plans
-- page) and 'not_for_product' (monthly plan, another product, plan or currency).
create function public.promo_quote(p_user_id uuid, p_code text, p_price_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_promo public.promo_codes;
  v_price public.prices;
  v_problem text;
  v_discount integer;
  v_final integer;
begin
  select * into v_promo from public.promo_codes where code = upper(trim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if v_promo.kind = 'credits' then return jsonb_build_object('status', 'credits_code'); end if;
  v_problem := public.promo_code_problem(v_promo, p_user_id);
  if v_problem is not null then return jsonb_build_object('status', v_problem); end if;

  select * into v_price from public.prices where id = p_price_id;
  if not found
     or v_price.kind not in ('exam_pack', 'topup')
     or (v_promo.product_kinds is not null and not (v_price.kind::text = any (v_promo.product_kinds)))
     or (v_promo.plan_ids is not null and (v_price.plan_id is null or not (v_price.plan_id::text = any (v_promo.plan_ids))))
     or (v_promo.kind = 'fixed' and v_promo.currency <> v_price.currency) then
    return jsonb_build_object('status', 'not_for_product');
  end if;

  v_discount := case v_promo.kind
    when 'percent' then round(v_price.amount_minor * v_promo.percent_off / 100.0)::integer
    else least(v_promo.amount_off_minor, v_price.amount_minor)
  end;
  v_final := v_price.amount_minor - v_discount;
  return jsonb_build_object(
    'status', 'ok', 'promo_id', v_promo.id, 'code', v_promo.code, 'price_id', v_price.id, 'currency', v_price.currency,
    'amount_minor', v_price.amount_minor, 'discount_minor', v_discount, 'final_minor', v_final,
    'free', v_final < public.provider_minimum_minor(v_price.currency)
  );
end;
$$;

create function public.quote_promo_code(p_code text, p_price_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  return public.promo_quote(auth.uid(), p_code, p_price_id) - 'promo_id';
end;
$$;

comment on function public.quote_promo_code(text, text) is
  'M11.5-B3: what a discount code does to a price for the signed-in student (checkout preview).';

-- ── create-checkout: hold one use ───────────────────────────────────────────────────────────────
-- Locks the code (so two checkouts can't both take its last use), quotes again and, when it's a paid
-- discount, records a 'reserved' use. Returns the quote plus redemption_id.
create function public.promo_reserve(p_user_id uuid, p_code text, p_price_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_quote jsonb;
  v_id uuid;
begin
  perform 1 from public.promo_codes where code = upper(trim(coalesce(p_code, ''))) for update;
  v_quote := public.promo_quote(p_user_id, p_code, p_price_id);
  if v_quote ->> 'status' <> 'ok' or (v_quote ->> 'free')::boolean then
    return v_quote;
  end if;
  insert into public.promo_redemptions (promo_id, user_id, kind, status, price_id, list_amount_minor, amount_saved_minor, currency)
  select (v_quote ->> 'promo_id')::uuid, p_user_id, p.kind, 'reserved', p_price_id,
         (v_quote ->> 'amount_minor')::integer, (v_quote ->> 'discount_minor')::integer, v_quote ->> 'currency'
  from public.promo_codes p where p.id = (v_quote ->> 'promo_id')::uuid
  returning id into v_id;
  return v_quote || jsonb_build_object('redemption_id', v_id);
end;
$$;

create function public.promo_set_order(p_redemption_id uuid, p_order_ref text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$ update public.promo_redemptions set order_ref = left(p_order_ref, 100) where id = p_redemption_id and status = 'reserved' $$;

-- ── billing-webhook: the discounted purchase went through ──────────────────────────────────────
-- Idempotent: only a reserved use of this student changes. Saved = list price − what was paid.
create function public.promo_mark_paid(p_redemption_id uuid, p_user_id uuid, p_amount_minor integer, p_currency text, p_payment_ref text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.promo_redemptions r
  set status = 'paid',
      amount_saved_minor = case when p_amount_minor is null then r.amount_saved_minor
                                else greatest(coalesce(r.list_amount_minor, 0) - p_amount_minor, 0) end,
      currency = coalesce(upper(p_currency), r.currency),
      order_ref = coalesce(r.order_ref, left(p_payment_ref, 100))
  where r.id = p_redemption_id and r.user_id = p_user_id and r.status = 'reserved';
  return found;
end;
$$;

-- ── Below the provider minimum: grant it free ──────────────────────────────────────────────────
-- Returns the quote with status 'granted' (and kind), or the quote unchanged when it isn't a free one.
create function public.promo_grant_free(p_user_id uuid, p_code text, p_price_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_quote jsonb;
  v_price public.prices;
  v_redemption uuid;
  v_sub uuid;
  v_end timestamptz;
begin
  perform 1 from public.promo_codes where code = upper(trim(coalesce(p_code, ''))) for update;
  v_quote := public.promo_quote(p_user_id, p_code, p_price_id);
  if v_quote ->> 'status' <> 'ok' or not (v_quote ->> 'free')::boolean then
    return v_quote;
  end if;
  select * into v_price from public.prices where id = p_price_id;

  insert into public.promo_redemptions (promo_id, user_id, kind, status, price_id, list_amount_minor, amount_saved_minor, currency, order_ref)
  select (v_quote ->> 'promo_id')::uuid, p_user_id, p.kind, 'paid', v_price.id, v_price.amount_minor, v_price.amount_minor, v_price.currency, 'free'
  from public.promo_codes p where p.id = (v_quote ->> 'promo_id')::uuid
  returning id into v_redemption;

  if v_price.kind = 'topup' then
    perform public.billing_grant('promo:' || v_redemption, p_user_id, null, 'topup', 'topup', v_price.credits,
      now() + interval '12 months', v_price.id, 'manual', null, 0, v_price.currency);
  else
    -- An exam pack: 3 months of the plan and its credits, as a paid one (manual, nothing charged).
    v_end := now() + interval '3 months';
    insert into public.subscriptions (user_id, plan_id, kind, price_id, provider, status, current_period_start, current_period_end, currency, amount_minor)
    values (p_user_id, v_price.plan_id, 'exam_pack', v_price.id, 'manual', 'active', now(), v_end, v_price.currency, 0)
    returning id into v_sub;
    perform public.billing_grant('promo:' || v_redemption, p_user_id, v_sub, 'exam_pack', 'exam_pack', v_price.credits,
      v_end, v_price.id, 'manual', null, 0, v_price.currency);
    perform public.billing_sync_profile(p_user_id);
  end if;
  return v_quote || jsonb_build_object('status', 'granted', 'kind', v_price.kind, 'redemption_id', v_redemption);
end;
$$;

revoke all on function public.provider_minimum_minor(text) from public, anon;
revoke all on function public.promo_quote(uuid, text, text) from public, anon, authenticated;
revoke all on function public.promo_reserve(uuid, text, text) from public, anon, authenticated;
revoke all on function public.promo_set_order(uuid, text) from public, anon, authenticated;
revoke all on function public.promo_mark_paid(uuid, uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.promo_grant_free(uuid, text, text) from public, anon, authenticated;
revoke all on function public.quote_promo_code(text, text) from public, anon;
grant execute on function public.promo_quote(uuid, text, text) to service_role;
grant execute on function public.promo_reserve(uuid, text, text) to service_role;
grant execute on function public.promo_set_order(uuid, text) to service_role;
grant execute on function public.promo_mark_paid(uuid, uuid, integer, text, text) to service_role;
grant execute on function public.promo_grant_free(uuid, text, text) to service_role;
grant execute on function public.quote_promo_code(text, text) to authenticated;
grant execute on function public.provider_minimum_minor(text) to authenticated, service_role;

-- The admin list counts completed uses only (a checkout still being paid isn't a use yet).
create or replace function public.admin_list_promo_codes()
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
      'uses', (select count(*) from public.promo_redemptions r where r.promo_id = p.id and r.status = 'paid'),
      'pending', (select count(*) from public.promo_redemptions r where r.promo_id = p.id and r.status = 'reserved' and r.created_at > now() - interval '1 hour'),
      'credits_granted', (select coalesce(sum(r.credits_granted), 0) from public.promo_redemptions r where r.promo_id = p.id and r.status = 'paid'),
      'saved', (select coalesce(jsonb_object_agg(x.currency, x.saved), '{}'::jsonb) from (
        select r.currency, sum(r.amount_saved_minor) as saved from public.promo_redemptions r
        where r.promo_id = p.id and r.status = 'paid' and r.currency is not null group by r.currency) x)
    ) order by p.created_at desc)
    from public.promo_codes p
  ), '[]'::jsonb);
end;
$$;
