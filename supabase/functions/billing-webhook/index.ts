// POST /functions/v1/billing-webhook (M9-B3). Razorpay and Paddle send their webhooks here.
// No JWT (config.toml: verify_jwt = false): the provider's signature is the authentication.
//
//   1. Which provider: the signature header (X-Razorpay-Signature or Paddle-Signature).
//   2. Verify the signature over the raw body (401, nothing stored, if it fails).
//   3. Store the event (payment_events, unique by provider + event id). A redelivery of an event
//      already applied returns 200 at once.
//   4. Normalise it (_shared/billing.ts) and apply it in one transaction
//      (billing_apply_event: subscriptions, profiles.plan, credits; M9-B3/B4).
//      A Razorpay plan change (subscription_replaced): the old subscription is cancelled at its
//      cycle end first, so the student is never billed by both; if that fails, nothing is applied
//      and the provider retries.
//      A monthly plan → exam pack (switch_from): a monthly subscription from before (autopay) is
//      cancelled at once the same way (its unused days were taken off the pack's price), and
//      billing_apply_pack_switch adds the pack and ends it in one transaction. A month paid once
//      has nothing at the provider to stop.
//   5. If applying fails, the reason is kept on the event and we answer 500, so the provider
//      retries; the retry applies it (it was never marked processed).

import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { normalisePaddle, normaliseRazorpay, paddle, ProviderError, razorpay, verifyPaddleSignature, verifyRazorpaySignature } from "../_shared/billing.ts";
import type { Json } from "../_shared/db.ts";

Deno.serve(createHandler({ name: "billing-webhook", auth: "none" }, async ({ req, admin }) => {
  const raw = await req.text();
  const rzpSignature = req.headers.get("x-razorpay-signature");
  const paddleSignature = req.headers.get("paddle-signature");

  let provider: "razorpay" | "paddle";
  if (rzpSignature) {
    if (!(await verifyRazorpaySignature(raw, rzpSignature, Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? ""))) {
      throw errors.unauthorized("Invalid signature");
    }
    provider = "razorpay";
  } else if (paddleSignature) {
    if (!(await verifyPaddleSignature(raw, paddleSignature, Deno.env.get("PADDLE_WEBHOOK_SECRET") ?? ""))) {
      throw errors.unauthorized("Invalid signature");
    }
    provider = "paddle";
  } else {
    throw errors.unauthorized("Missing signature");
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw errors.badRequest("Body must be valid JSON");
  }

  const eventId = provider === "razorpay" ? req.headers.get("x-razorpay-event-id") : String(payload.event_id ?? "");
  const eventType = String((provider === "razorpay" ? payload.event : payload.event_type) ?? "");
  if (!eventId || !eventType) throw errors.badRequest("Missing event id or type");

  const event = provider === "razorpay" ? normaliseRazorpay(eventType, payload) : normalisePaddle(eventType, payload);
  const db = admin();

  const { data: stored, error: recordError } = await db.rpc("billing_record_event", {
    p_provider: provider,
    p_event_id: eventId,
    p_event_type: eventType,
    p_payload: payload as Json,
  });
  if (recordError) throw recordError;
  const row = stored as { id: number; duplicate: boolean; processed: boolean };
  if (row.processed) return { received: true, duplicate: true };

  if (event.action === "subscription_replaced" && event.replaces) {
    try {
      await razorpay().cancelAtCycleEnd(event.replaces);
    } catch (err) {
      // 400: already cancelled (e.g. a retry of this event). Anything else: retry later.
      if (!(err instanceof ProviderError && err.status === 400)) {
        await db.rpc("billing_event_failed", { p_id: row.id, p_error: `cancel old ${event.replaces}: ${err instanceof ProviderError ? err.status : "error"}` });
        throw errors.internal("Couldn't cancel the replaced subscription. It will be retried.");
      }
    }
  }

  // subscription.authenticated carries no payment: fetch the upgrade's upfront charge, so it is
  // recorded (revenue, refunds). A downgrade has none.
  if (event.action === "subscription_replaced" && event.subscription_id && !event.payment_id) {
    try {
      Object.assign(event, await razorpay().firstPayment(event.subscription_id));
    } catch (err) {
      const why = err instanceof ProviderError ? `${err.status} ${err.reason}` : "error";
      await db.rpc("billing_event_failed", { p_id: row.id, p_error: `invoices ${event.subscription_id}: ${why}` });
      throw errors.internal("Couldn't read the upgrade payment. It will be retried.");
    }
  }

  const switching = event.action === "payment_completed" && Boolean(event.switch_from) && Boolean(event.user_id);
  if (switching) {
    const { data: old, error: oldError } = await db.from("subscriptions").select("provider_subscription_id")
      .eq("id", event.switch_from!).eq("user_id", event.user_id!).eq("kind", "subscription").eq("provider", provider).maybeSingle();
    if (oldError) throw oldError;
    // A month paid once (an order / transaction id) has nothing at the provider to stop.
    if (old?.provider_subscription_id?.startsWith("sub_")) {
      try {
        if (provider === "razorpay") await razorpay().cancelNow(old.provider_subscription_id);
        else await paddle().cancelNow(old.provider_subscription_id);
      } catch (err) {
        // 400: already cancelled (e.g. a retry of this event). Anything else: retry later.
        if (!(err instanceof ProviderError && err.status === 400)) {
          const why = err instanceof ProviderError ? `${err.status} ${err.reason}` : "error";
          await db.rpc("billing_event_failed", { p_id: row.id, p_error: `cancel monthly ${old.provider_subscription_id}: ${why}` });
          throw errors.internal("Couldn't stop the monthly subscription. It will be retried.");
        }
      }
    }
  }

  const { data: applied, error: applyError } = await db.rpc(switching ? "billing_apply_pack_switch" : "billing_apply_event", {
    p_id: row.id,
    p_event: event as unknown as Json,
  });
  if (applyError) {
    await db.rpc("billing_event_failed", { p_id: row.id, p_error: `${applyError.code ?? ""} ${applyError.message}`.trim() });
    console.error(`[billing-webhook] ${provider} ${eventType} ${eventId}: ${applyError.code} ${applyError.message}`);
    throw errors.internal("Event stored; applying it failed. It will be retried.");
  }
  // M11.5-B3: a one-time purchase with a discount code: its held use now counts, with what was saved.
  // Never fails the webhook (the purchase is already granted).
  if (event.action === "payment_completed" && event.promo_redemption && event.user_id) {
    const { error: promoError } = await db.rpc("promo_mark_paid", {
      p_redemption_id: event.promo_redemption,
      p_user_id: event.user_id,
      p_amount_minor: event.amount_minor ?? (null as unknown as number),
      p_currency: event.currency ?? (null as unknown as string),
      p_payment_ref: event.payment_id ?? event.order_id ?? (null as unknown as string),
    });
    if (promoError) console.error(`[billing-webhook] promo_mark_paid ${event.promo_redemption}: ${promoError.code}`);
  }
  return { received: true, ...(applied as Record<string, unknown>) };
}));
