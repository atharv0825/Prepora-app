// No second payment while one is being confirmed. Each plan checkout is noted (billing_checkouts);
// before starting another, the student's recent ones are checked: paid at the provider but not yet
// applied here (no webhook for it processed) → refuse. After 24 h it stops blocking (the provider
// has given up retrying by then; support sorts it out).

import { paddle, ProviderError, razorpay } from "./billing.ts";
import { errors } from "./errors.ts";

export type Checkout = { provider: "razorpay" | "paddle"; ref: string };

/** Pure part: the first recent checkout that is paid but not applied. */
export async function findUnconfirmed(
  checkouts: Checkout[],
  isApplied: (c: Checkout) => Promise<boolean>,
  isPaid: (c: Checkout) => Promise<boolean>,
): Promise<Checkout | null> {
  for (const c of checkouts) {
    if (await isApplied(c)) continue;
    if (await isPaid(c)) return c;
  }
  return null;
}

// deno-lint-ignore no-explicit-any
export async function refuseIfUnconfirmed(db: any, userId: string): Promise<void> {
  const { data, error } = await db.from("billing_checkouts").select("provider, ref")
    .eq("user_id", userId).gt("created_at", new Date(Date.now() - 86_400_000).toISOString())
    .order("created_at", { ascending: false }).limit(5);
  if (error) throw error;

  const waiting = await findUnconfirmed(
    data as Checkout[],
    async (c) => {
      // Provider ids are letters, digits and "_": safe inside the filter.
      if (!/^[A-Za-z0-9_]+$/.test(c.ref)) return true;
      const paths = c.provider === "razorpay"
        ? ["payload->payload->order->entity->>id", "payload->payload->subscription->entity->>id"]
        : ["payload->data->>id"];
      const { data: events, error: e } = await db.from("payment_events").select("id")
        .eq("provider", c.provider).not("processed_at", "is", null).is("error", null)
        .or(paths.map((p) => `${p}.eq.${c.ref}`).join(",")).limit(1);
      if (e) throw e;
      return events.length > 0;
    },
    async (c) => {
      try {
        return await (c.provider === "razorpay" ? razorpay().isPaid(c.ref) : paddle().isPaid(c.ref));
      } catch (err) {
        // The provider doesn't know it (e.g. the API keys changed): it can't be waiting.
        if (err instanceof ProviderError && (err.status === 400 || err.status === 404)) return false;
        throw err;
      }
    },
  );
  if (waiting) throw errors.conflict("Your last payment is still being confirmed. Please wait a few minutes; don't pay again.");
}

// deno-lint-ignore no-explicit-any
export async function noteCheckout(db: any, userId: string, provider: Checkout["provider"], ref: string): Promise<void> {
  const { error } = await db.from("billing_checkouts").insert({ user_id: userId, provider, ref });
  if (error) throw error;
}
