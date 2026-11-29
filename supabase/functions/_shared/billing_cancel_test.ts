// Support ending a plan: what counts as "already cancelled".
import { cancelRazorpayIfLive, ProviderError } from "./billing.ts";

const refused = new ProviderError("razorpay", 400, "{}");

function fake(cancel: Error | null, live: boolean | Error) {
  return {
    cancelNow: () => (cancel ? Promise.reject(cancel) : Promise.resolve()),
    isPaid: () => (live instanceof Error ? Promise.reject(live) : Promise.resolve(live)),
  };
}

async function fails(p: Promise<unknown>): Promise<boolean> {
  return await p.then(() => false, () => true);
}

Deno.test("cancelRazorpayIfLive: cancels, or accepts one that already ended or is unknown", async () => {
  await cancelRazorpayIfLive(fake(null, false), "sub_a");
  await cancelRazorpayIfLive(fake(refused, false), "sub_ended");
  await cancelRazorpayIfLive(fake(refused, refused), "sub_unknown");
});

Deno.test("cancelRazorpayIfLive: a live one that is refused, or a provider outage, is an error", async () => {
  if (!(await fails(cancelRazorpayIfLive(fake(refused, true), "sub_live")))) throw new Error("live and refused must fail");
  if (!(await fails(cancelRazorpayIfLive(fake(new ProviderError("razorpay", 502, ""), false), "sub_x")))) throw new Error("502 must fail");
});
