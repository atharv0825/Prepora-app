// POST /functions/v1/manage-subscription (M9-B4/B5). Contract: packages/shared/src/api/billing.ts
// (ManageSubscriptionRequest → ManageSubscriptionResponse). Acts on the student's running monthly
// subscription or exam pack.
//
//   portal       Paddle: a customer portal link (invoices). Razorpay has no portal: 409 conflict.
//   (No cancel: nothing renews by itself, so there is nothing to cancel. Support ends plans: admin-end-plan.)
//   change_plan  Everything is paid once (no autopay), so a change is a one-time checkout:
//
// A month paid once (a monthly price bought as an order / one-time transaction): change_plan to a
// higher monthly plan upgrades it for the time left, to the same end date: the price difference
// × the months it covers × the share left, with the extra credits likewise (packUpgradeQuote). The
// answer is { checkout }; the webhook (upgrade_of) moves it to the new plan and adds the credits.
// A lower plan: not until it ends (then the student buys that one).
//
// Exam pack (paid once): change_plan to the Platinum exam pack upgrades it for the days
// left: a one-time charge of the price difference × the share of the pack left, with the extra
// credits likewise (packUpgradeQuote). The answer is { checkout }: the app opens it like a purchase,
// and the webhook (upgrade_of in the metadata) moves the same pack to Platinum and adds the credits.
//
// Monthly plan → exam pack of the same or a higher plan (change_plan with a pack's price): the
// pack starts now and the monthly plan stops. The unused part of the paid month comes off the
// price (packSwitchQuote). The answer is { checkout }; the webhook (switch_from in the metadata)
// cancels the monthly subscription at the provider and applies both (billing_apply_pack_switch).
// The ladder: a higher plan or a longer term only. An exam pack never goes back to monthly.
//
// A monthly plan from before (a provider subscription, id "sub_…", autopay) can still move to an
// exam pack, but not to another monthly plan: that would start a new autopay.

import { z } from "../_shared/deps.ts";
import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { MIN_UPGRADE_MINOR, packSwitchQuote, packUpgradeQuote, paddle, PLAN_RANK, ProviderError, razorpay } from "../_shared/billing.ts";
import { noteCheckout, refuseIfUnconfirmed } from "../_shared/billing_pending.ts";

// Same as ManageSubscriptionRequest (packages/shared/src/api/billing.ts).
const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("portal") }).strict(),
  z.object({ action: z.literal("change_plan"), price_id: z.string().regex(/^[a-z][a-z0-9_]{2,59}$/) }).strict(),
]);

type Offer = { id: string; plan_id: string | null };
type Prices = { enabled: boolean; subscriptions: Offer[]; exam_packs: Offer[] };

const COLUMNS =
  "id, plan_id, kind, provider, provider_subscription_id, provider_customer_id, status, current_period_start, current_period_end, cancel_at_period_end, scheduled_price_id, replaced_by_provider_id, price_id, currency, amount_minor";

Deno.serve(createHandler({ name: "manage-subscription", auth: "required", input: Input }, async ({ input, user, admin }) => {
  const db = admin();
  const me = user!;

  const { data: subs, error } = await db.from("subscriptions").select(COLUMNS)
    .eq("user_id", me.id).in("kind", ["subscription", "exam_pack"]).in("status", ["active", "past_due"])
    .in("provider", ["razorpay", "paddle"])
    .order("current_period_end", { ascending: false }).limit(1);
  if (error) throw error;
  const sub = subs[0];
  if (!sub?.provider_subscription_id) throw errors.notFound("You don't have a plan to manage.");
  const pack = sub.kind === "exam_pack";
  /** A month paid once (not a provider subscription from before, which renewed by itself). */
  const paidOnce = sub.kind === "subscription" && !sub.provider_subscription_id.startsWith("sub_");

  /** Months a running monthly row covers (more than one when it was paid again early). */
  const monthsCovered = () =>
    Math.max(1, Math.round((Date.parse(sub.current_period_end) - Date.parse(sub.current_period_start)) / (30.44 * 86_400_000)));

  /** Exam pack → a higher plan's exam pack for the days left: a one-time checkout. */
  const upgradePack = async () => {
    if (input.action !== "change_plan") throw errors.badRequest();
    const { data: profile } = await db.from("profiles").select("country_code, full_name").eq("id", me.id).maybeSingle();
    const { data: prices, error: gError } = await db.rpc("get_prices", { p_country: profile?.country_code ?? "" });
    if (gError) throw gError;
    const offer = (prices as unknown as Prices | null)?.exam_packs.find((o) => o.id === input.price_id);
    if (!offer) throw errors.priceNotAvailable();
    const { data: rows, error: pError } = await db.from("prices")
      .select("id, kind, plan_id, provider, provider_price_id, currency, amount_minor, credits")
      .in("id", [offer.id, sub.price_id ?? ""]);
    if (pError) throw pError;
    const target = rows.find((r) => r.id === offer.id);
    const current = rows.find((r) => r.id === sub.price_id);
    if (!target || !current) throw errors.priceNotAvailable();
    if (target.provider !== sub.provider) throw errors.conflict("This upgrade isn't available for how you paid.");
    if ((PLAN_RANK[target.plan_id!] ?? 0) <= (PLAN_RANK[sub.plan_id] ?? 0)) {
      throw errors.conflict("An exam pack can only be upgraded. It ends on its own date.");
    }
    if (target.currency !== current.currency) throw errors.conflict("This upgrade isn't available in your currency.");
    const quote = packUpgradeQuote({
      fromAmountMinor: sub.amount_minor ?? current.amount_minor,
      toAmountMinor: target.amount_minor,
      fromCredits: current.credits ?? 0,
      toCredits: target.credits ?? 0,
      start: sub.current_period_start,
      end: sub.current_period_end,
    });
    if (quote.amount_minor < MIN_UPGRADE_MINOR) throw errors.conflict("Your pack ends too soon to upgrade it.");

    const metadata = { user_id: me.id, price_id: target.id, upgrade_of: sub.id, upgrade_credits: String(quote.credits) };
    const name = `Upgrade to ${target.plan_id === "platinum" ? "Platinum" : "Gold"} exam pack (${quote.days_left} days left)`;
    if (sub.provider === "razorpay") {
      const rp = razorpay();
      const order = await rp.createOrder(quote.amount_minor, target.currency, `up:${sub.id.slice(0, 18)}`, metadata);
      await noteCheckout(db, me.id, "razorpay", order.id);
      return {
        checkout: {
          provider: "razorpay" as const,
          mode: "order" as const,
          order_id: order.id,
          price_id: target.id,
          key_id: rp.keyId,
          amount_minor: quote.amount_minor,
          currency: "INR" as const,
          description: name,
          prefill: { ...(profile?.full_name ? { name: profile.full_name } : {}), ...(me.email ? { email: me.email } : {}) },
        },
      };
    }
    const pd = paddle();
    const txn = await pd.createCustomTransaction(`Prepora: ${name}`, quote.amount_minor, target.currency, metadata);
    await noteCheckout(db, me.id, "paddle", txn.id);
    return { checkout: { provider: "paddle" as const, price_id: target.id, environment: pd.environment, client_token: pd.clientToken, transaction_id: txn.id } };
  };

  /** Monthly → exam pack: a one-time checkout for the pack, less the unused part of this month. */
  const switchToPack = async (offer: Offer, country: { country_code: string | null; full_name: string | null } | null) => {
    if (sub.replaced_by_provider_id || sub.scheduled_price_id) {
      throw errors.conflict("A plan change is already booked. Buy the pack after it starts.");
    }
    const { data: target, error: pError } = await db.from("prices")
      .select("id, plan_id, provider, currency, amount_minor").eq("id", offer.id).single();
    if (pError) throw pError;
    if ((PLAN_RANK[target.plan_id!] ?? 0) < (PLAN_RANK[sub.plan_id] ?? 0)) {
      throw errors.conflict("You can move to the same plan for longer, or to a higher one.");
    }
    if (target.provider !== sub.provider || (sub.currency && target.currency !== sub.currency)) {
      throw errors.conflict("This pack isn't available for how you paid.");
    }
    const quote = packSwitchQuote({
      paidMinor: sub.status === "active" ? (sub.amount_minor ?? 0) * (paidOnce ? monthsCovered() : 1) : 0,
      packAmountMinor: target.amount_minor,
      start: sub.current_period_start,
      end: sub.current_period_end,
    });
    if (quote.amount_minor < MIN_UPGRADE_MINOR) throw errors.conflict("This pack can't be bought right now.");

    const metadata = { user_id: me.id, price_id: target.id, switch_from: sub.id };
    const name = `${target.plan_id === "platinum" ? "Platinum" : "Gold"} 3-month exam pack`;
    if (sub.provider === "razorpay") {
      const rp = razorpay();
      const order = await rp.createOrder(quote.amount_minor, target.currency, `sw:${sub.id.slice(0, 18)}`, metadata);
      await noteCheckout(db, me.id, "razorpay", order.id);
      return {
        checkout: {
          provider: "razorpay" as const,
          mode: "order" as const,
          order_id: order.id,
          price_id: target.id,
          key_id: rp.keyId,
          amount_minor: quote.amount_minor,
          currency: "INR" as const,
          description: name,
          prefill: { ...(country?.full_name ? { name: country.full_name } : {}), ...(me.email ? { email: me.email } : {}) },
        },
      };
    }
    const pd = paddle();
    const txn = await pd.createCustomTransaction(`Prepora: ${name}`, quote.amount_minor, target.currency, metadata);
    await noteCheckout(db, me.id, "paddle", txn.id);
    return { checkout: { provider: "paddle" as const, price_id: target.id, environment: pd.environment, client_token: pd.clientToken, transaction_id: txn.id } };
  };

  /** A month paid once → a higher monthly plan for the time left: a one-time checkout. */
  const upgradeMonth = async (offer: Offer, profile: { full_name: string | null } | null) => {
    const { data: rows, error: pError } = await db.from("prices")
      .select("id, plan_id, provider, currency, amount_minor").in("id", [offer.id, sub.price_id ?? ""]);
    if (pError) throw pError;
    const target = rows.find((r) => r.id === offer.id);
    const current = rows.find((r) => r.id === sub.price_id);
    if (!target || !current) throw errors.priceNotAvailable();
    const up = (PLAN_RANK[target.plan_id!] ?? 0) - (PLAN_RANK[sub.plan_id] ?? 0);
    if (up === 0) throw errors.conflict("You're already on this plan.");
    if (up < 0) throw errors.conflict("You can move to a lower plan when this one ends.");
    if (target.provider !== sub.provider || target.currency !== current.currency) {
      throw errors.conflict("This upgrade isn't available for how you paid.");
    }
    const { data: plans, error: lError } = await db.from("plans").select("id, limits").in("id", [sub.plan_id, target.plan_id!]);
    if (lError) throw lError;
    const monthlyCredits = (id: string) => Number((plans.find((p) => p.id === id)?.limits as { monthly_credits?: number } | null)?.monthly_credits ?? 0);
    // Paid again early, a row covers more than one month: the difference is for all of them.
    const months = monthsCovered();
    const quote = packUpgradeQuote({
      fromAmountMinor: current.amount_minor * months,
      toAmountMinor: target.amount_minor * months,
      fromCredits: monthlyCredits(sub.plan_id) * months,
      toCredits: monthlyCredits(target.plan_id!) * months,
      start: sub.current_period_start,
      end: sub.current_period_end,
    });
    if (quote.amount_minor < MIN_UPGRADE_MINOR) throw errors.conflict("Your plan ends too soon to upgrade it.");

    const metadata = { user_id: me.id, price_id: target.id, upgrade_of: sub.id, upgrade_credits: String(quote.credits) };
    const name = `Upgrade to ${target.plan_id === "platinum" ? "Platinum" : "Gold"} (${quote.days_left} days left)`;
    if (sub.provider === "razorpay") {
      const rp = razorpay();
      const order = await rp.createOrder(quote.amount_minor, target.currency, `mu:${sub.id.slice(0, 18)}`, metadata);
      await noteCheckout(db, me.id, "razorpay", order.id);
      return {
        checkout: {
          provider: "razorpay" as const,
          mode: "order" as const,
          order_id: order.id,
          price_id: target.id,
          key_id: rp.keyId,
          amount_minor: quote.amount_minor,
          currency: "INR" as const,
          description: name,
          prefill: { ...(profile?.full_name ? { name: profile.full_name } : {}), ...(me.email ? { email: me.email } : {}) },
        },
      };
    }
    const pd = paddle();
    const txn = await pd.createCustomTransaction(`Prepora: ${name}`, quote.amount_minor, target.currency, metadata);
    await noteCheckout(db, me.id, "paddle", txn.id);
    return { checkout: { provider: "paddle" as const, price_id: target.id, environment: pd.environment, client_token: pd.clientToken, transaction_id: txn.id } };
  };

  try {
    if (input.action === "portal") {
      if (sub.provider !== "paddle" || !sub.provider_customer_id) {
        throw errors.conflict("Change your plan here.");
      }
      const ids = sub.provider_subscription_id.startsWith("sub_") ? [sub.provider_subscription_id] : [];
      return { url: await paddle().portalUrl(sub.provider_customer_id, ids) };
    }

    // change_plan
    await refuseIfUnconfirmed(db, me.id);
    if (pack) return await upgradePack();
    const { data: profile } = await db.from("profiles").select("country_code, full_name").eq("id", me.id).maybeSingle();
    const { data: prices, error: gError } = await db.rpc("get_prices", { p_country: profile?.country_code ?? "" });
    if (gError) throw gError;
    const packOffer = (prices as unknown as Prices | null)?.exam_packs.find((o) => o.id === input.price_id);
    if (packOffer) return await switchToPack(packOffer, profile);
    const offer = (prices as unknown as Prices | null)?.subscriptions.find((o) => o.id === input.price_id);
    if (!offer) throw errors.priceNotAvailable();
    if (!paidOnce) throw errors.conflict("This plan renews by itself from before. You can change it when it ends.");
    return await upgradeMonth(offer, profile);
  } catch (err) {
    if (err instanceof ProviderError) {
      console.error(`[manage-subscription] ${err.provider} ${err.status} ${input.action}: ${err.reason}`);
      throw errors.internal("The payment provider didn't respond. Try again in a minute.");
    }
    throw err;
  }
}));
