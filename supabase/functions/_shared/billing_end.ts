// Stopping everything that could still charge a student, at Razorpay and Paddle (M9-A1, M11-B1).
// Used by admin-end-plan (support puts a student back on Free) and delete-account.
//
//   1. Razorpay plan changes not started yet: the booked replacement (replaced_by_provider_id) and
//      any subscription from the student's plan checkouts, so none of them can charge later.
//   2. Every running monthly plan paid through Razorpay or Paddle is ended here; one from before
//      that renewed by itself (a provider subscription, "sub_…") is first cancelled at the
//      provider NOW (no refund; refunds are done in the provider's dashboard). A month paid once
//      (an order / transaction id) has nothing at the provider to stop. The provider's later
//      "cancelled" webhook finds it already ended.
// If a provider refuses a cancellation, the error is returned as a 409 and nothing more is changed.

import { errors } from "./errors.ts";
import type { DbClient } from "./auth.ts";
import { cancelRazorpayIfLive, paddle, ProviderError, razorpay } from "./billing.ts";

/** Cancels the student's provider plans; returns what was cancelled ("razorpay sub_…"). */
export async function cancelProviderPlans(db: DbClient, userId: string, tag: string): Promise<string[]> {
  const { data: subs, error } = await db.from("subscriptions")
    .select("id, provider, provider_subscription_id")
    .eq("user_id", userId).eq("kind", "subscription")
    .in("provider", ["razorpay", "paddle"]).in("status", ["active", "past_due"]);
  if (error) throw error;

  // Razorpay subscriptions that aren't a running row of their own but could still charge.
  const { data: booked, error: bookedError } = await db.from("subscriptions").select("id, replaced_by_provider_id")
    .eq("user_id", userId).eq("provider", "razorpay").not("replaced_by_provider_id", "is", null);
  if (bookedError) throw bookedError;
  const { data: started, error: startedError } = await db.from("billing_checkouts").select("ref")
    .eq("user_id", userId).eq("provider", "razorpay").like("ref", "sub%");
  if (startedError) throw startedError;
  const running = new Set(subs.map((s) => s.provider_subscription_id));
  const waiting = [...new Set([...booked.map((b) => b.replaced_by_provider_id!), ...started.map((c) => c.ref)])]
    .filter((id) => !running.has(id));

  const cancelled: string[] = [];
  for (const id of waiting) {
    try {
      await cancelRazorpayIfLive(razorpay(), id);
    } catch (err) {
      if (err instanceof ProviderError) {
        console.error(`[${tag}] ${err.provider} ${err.status} cancelling a booked change: ${err.reason}`);
        throw errors.conflict(`Razorpay didn't cancel a booked plan change (${err.status}). Cancel it in their dashboard, then try again.`);
      }
      throw err;
    }
  }
  if (booked.length > 0) {
    const { error: clearError } = await db.from("subscriptions")
      .update({ replaced_by_provider_id: null, scheduled_price_id: null }).in("id", booked.map((b) => b.id));
    if (clearError) throw clearError;
    cancelled.push(...booked.map((b) => `razorpay booked ${b.replaced_by_provider_id}`));
  }

  for (const s of subs) {
    if (!s.provider_subscription_id) continue;
    // A month paid once (not "sub_…"): nothing at the provider can charge again.
    const autopay = s.provider_subscription_id.startsWith("sub_");
    try {
      if (autopay && s.provider === "razorpay") await cancelRazorpayIfLive(razorpay(), s.provider_subscription_id);
      else if (autopay) await paddle().cancelNow(s.provider_subscription_id);
    } catch (err) {
      if (err instanceof ProviderError) {
        console.error(`[${tag}] ${err.provider} ${err.status} cancelling ${s.id}: ${err.reason}`);
        throw errors.conflict(`${s.provider === "razorpay" ? "Razorpay" : "Paddle"} didn't cancel the subscription (${err.status}). Cancel it in their dashboard, then try again.`);
      }
      throw err;
    }
    const now = new Date().toISOString();
    const { error: upError } = await db.from("subscriptions")
      .update({ status: "cancelled", cancelled_at: now, current_period_end: now })
      .eq("id", s.id).in("status", ["active", "past_due"]);
    if (upError) throw upError;
    cancelled.push(`${s.provider} ${s.provider_subscription_id}`);
  }
  return cancelled;
}
