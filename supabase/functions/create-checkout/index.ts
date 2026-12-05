// POST /functions/v1/create-checkout (M9-B2). Contract: packages/shared/src/api/billing.ts
// (CreateCheckoutRequest → CreateCheckoutResponse).
//
//   1. The price must be on sale in the student's country (profiles.country_code, set at
//      onboarding from the IP country; Paddle confirms the billing address): get_prices(). Else
//      422 price_not_available. The country must be open (launched).
//   2. A monthly plan or exam pack can't be bought on top of a running one (409
//      already_subscribed: changing plan is manage-subscription). Top-ups can always be bought.
//      The one exception: the same monthly plan again in the last RENEW_DAYS of its month
//      (renewing: the month is added to its end).
//   3. Everything is paid once, no autopay: a month of a plan, an exam pack or a top-up.
//      India (Razorpay): an order. Everyone else (Paddle): a transaction, opened in Paddle's
//      overlay checkout; a monthly plan as a one-time item at its price (never a recurring price).
//      The provider's price (Paddle price for packs and top-ups) is created on first use
//      (ensureProviderPrice) and saved in prices.provider_price_id.
//   4. { user_id, price_id } travels with the checkout (notes / custom_data), so billing-webhook
//      knows whose purchase it is. Nothing is granted here: only verified webhooks grant.

import { z } from "../_shared/deps.ts";
import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { RATE_LIMITS } from "../_shared/rate_limit.ts";
import { ensureProviderPrice, paddle, ProviderError, razorpay, RENEW_DAYS } from "../_shared/billing.ts";
import { noteCheckout, refuseIfUnconfirmed } from "../_shared/billing_pending.ts";

// Same as CreateCheckoutRequest (packages/shared/src/api/billing.ts).
const Input = z.object({
  price_id: z.string().regex(/^[a-z][a-z0-9_]{2,59}$/),
  // M11.5-B3: a discount code (exam packs and top-ups only).
  promo_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,29}$/).optional(),
}).strict();

type PromoQuote = { status: string; final_minor?: number; free?: boolean; redemption_id?: string; code?: string; kind?: string };

type Offer = { id: string; plan_id: string | null; period: string | null; credits: number | null; currency: string; amount_minor: number };
type Prices = { country: string; enabled: boolean; provider: "razorpay" | "paddle"; subscriptions: Offer[]; exam_packs: Offer[]; topups: Offer[] };

const PLAN_NAME: Record<string, string> = { gold: "Gold", platinum: "Platinum" };

Deno.serve(createHandler({ name: "create-checkout", rateLimit: RATE_LIMITS.checkout, auth: "required", input: Input }, async ({ input, user, admin }) => {
  const db = admin();
  const me = user!;

  const { data: profile, error: pError } = await db.from("profiles").select("country_code, full_name").eq("id", me.id).maybeSingle();
  if (pError) throw pError;
  if (!profile?.country_code) throw errors.priceNotAvailable("Set your country in Settings first.");

  const { data: prices, error: gError } = await db.rpc("get_prices", { p_country: profile.country_code });
  if (gError) throw gError;
  const sale = prices as unknown as Prices | null;
  if (!sale?.enabled) throw errors.priceNotAvailable();
  const offer = [...sale.subscriptions, ...sale.exam_packs, ...sale.topups].find((o) => o.id === input.price_id);
  if (!offer) throw errors.priceNotAvailable();

  const { data: price, error: rError } = await db.from("prices")
    .select("id, kind, plan_id, provider, provider_price_id, currency, amount_minor, credits")
    .eq("id", offer.id).single();
  if (rError) throw rError;

  if (price.kind !== "topup") {
    // Running = still giving access (active, or past_due within its grace period).
    const { data: live, error: sError } = await db.from("subscriptions").select("id, kind, plan_id, provider_subscription_id, current_period_end")
      .eq("user_id", me.id).in("status", ["active", "past_due"])
      .gt("current_period_end", new Date(Date.now() - 7 * 86_400_000).toISOString())
      .order("current_period_end", { ascending: false }).limit(1);
    if (sError) throw sError;
    const running = live[0];
    if (running) {
      const renewing = price.kind === "subscription" && running.kind === "subscription" && running.plan_id === price.plan_id &&
        !running.provider_subscription_id?.startsWith("sub_");
      if (!renewing) throw errors.alreadySubscribed("You already have a plan. Upgrade it in Settings.");
      const daysLeft = (Date.parse(running.current_period_end) - Date.now()) / 86_400_000;
      if (daysLeft > RENEW_DAYS) {
        throw errors.alreadySubscribed(`You can renew in the last ${RENEW_DAYS} days of your month.`);
      }
    }
  }

  // A plan already paid for but not yet confirmed must not be paid for again. Top-ups may repeat.
  if (price.kind !== "topup") await refuseIfUnconfirmed(db, me.id);

  const metadata: Record<string, string> = { user_id: me.id, price_id: price.id };
  let description = price.kind === "topup"
    ? `${price.credits} credits`
    : `${PLAN_NAME[price.plan_id!]}, ${price.kind === "exam_pack" ? "3-month exam pack" : "1 month"}`;

  // M11.5-B3: a discount code. Checked again under a lock and one use held; the order is made for
  // the final amount. Below the provider minimum, the purchase is granted now instead (no checkout).
  let amountMinor = price.amount_minor;
  let held: string | undefined;
  if (input.promo_code) {
    if (price.kind === "subscription") throw errors.promoInvalid("not_for_product", "Discount codes work on exam packs and top-ups, not monthly plans.");
    const { data: q, error: qError } = await db.rpc("promo_reserve", { p_user_id: me.id, p_code: input.promo_code, p_price_id: price.id });
    if (qError) throw qError;
    const quote = q as unknown as PromoQuote;
    if (quote.status !== "ok") throw errors.promoInvalid(quote.status);
    if (quote.free) {
      const { data: g, error: gError } = await db.rpc("promo_grant_free", { p_user_id: me.id, p_code: input.promo_code, p_price_id: price.id });
      if (gError) throw gError;
      const granted = g as unknown as PromoQuote;
      if (granted.status !== "granted") throw errors.promoInvalid(granted.status);
      return { provider: "free" as const, price_id: price.id, kind: price.kind as "exam_pack" | "topup" };
    }
    amountMinor = quote.final_minor!;
    held = quote.redemption_id!;
    metadata.promo_redemption = held;
    description = `${description} (code ${input.promo_code})`;
  }
  const releaseHold = async () => {
    if (held) await db.from("promo_redemptions").delete().eq("id", held).eq("status", "reserved");
  };

  try {
    if (price.provider === "razorpay") {
      const rp = razorpay();
      const base = {
        provider: "razorpay" as const,
        price_id: price.id,
        key_id: rp.keyId,
        amount_minor: amountMinor,
        currency: "INR" as const,
        description,
        prefill: { ...(profile.full_name ? { name: profile.full_name } : {}), ...(me.email ? { email: me.email } : {}) },
      };
      const order = await rp.createOrder(amountMinor, price.currency, `${price.id}:${me.id.slice(0, 8)}`, metadata);
      if (held) await db.rpc("promo_set_order", { p_redemption_id: held, p_order_ref: order.id });
      if (price.kind !== "topup") await noteCheckout(db, me.id, "razorpay", order.id);
      return { ...base, mode: "order", order_id: order.id };
    }

    const pd = paddle();
    let txn: { id: string };
    if (held || price.kind === "subscription") {
      // A one-time item at our own price: a discounted amount (Paddle shows and charges exactly
      // it), or a month of a plan (paid once: Paddle's catalog price for it would recur).
      txn = await pd.createCustomTransaction(description, amountMinor, price.currency, metadata);
      if (held) await db.rpc("promo_set_order", { p_redemption_id: held, p_order_ref: txn.id });
    } else {
      const paddlePriceId = await ensureProviderPrice(db, price, { paddle: () => pd });
      if (!paddlePriceId) throw notSetUp(price.id);
      txn = await pd.createTransaction(paddlePriceId, metadata);
    }
    if (price.kind !== "topup") await noteCheckout(db, me.id, "paddle", txn.id);
    return { provider: "paddle", price_id: price.id, environment: pd.environment, client_token: pd.clientToken, transaction_id: txn.id };
  } catch (err) {
    await releaseHold();
    if (err instanceof ProviderError) {
      console.error(`[create-checkout] ${err.provider} ${err.status} for ${price.id}: ${err.reason}`);
      throw errors.internal("The payment provider didn't respond. Try again in a minute.");
    }
    throw err;
  }
}));

/** A price the provider has no product for, and none could be made. */
function notSetUp(priceId: string) {
  console.error(`[create-checkout] ${priceId} has no provider_price_id`);
  return errors.priceNotAvailable("This option isn't on sale yet.");
}
