// No second payment while one is being confirmed, and the upgrade payment lookup.
import { razorpay } from "./billing.ts";
import { type Checkout, findUnconfirmed } from "./billing_pending.ts";

function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`actual:   ${a}\nexpected: ${e}`);
}

const list: Checkout[] = [{ provider: "razorpay", ref: "order_new" }, { provider: "razorpay", ref: "sub_old" }];
const yes = (refs: string[]) => (c: Checkout) => Promise.resolve(refs.includes(c.ref));

Deno.test("findUnconfirmed: only paid-but-not-applied blocks", async () => {
  assertEquals(await findUnconfirmed(list, yes([]), yes([])), null); // opened, never paid
  assertEquals(await findUnconfirmed(list, yes(["sub_old"]), yes(["sub_old"])), null); // paid and applied
  assertEquals(await findUnconfirmed(list, yes([]), yes(["sub_old"])), list[1]); // paid, not applied
});

Deno.test("razorpay: isPaid and firstPayment", async () => {
  Deno.env.set("RAZORPAY_KEY_ID", "rzp_test_x");
  Deno.env.set("RAZORPAY_KEY_SECRET", "x");
  const replies: Record<string, unknown> = {
    "/orders/order_a": { status: "attempted" },
    "/orders/order_b": { status: "paid" },
    "/subscriptions/sub_a": { status: "created" },
    "/subscriptions/sub_b": { status: "authenticated" },
    "/invoices?subscription_id=sub_b": {
      items: [{ status: "issued" }, { status: "paid", payment_id: "pay_U", amount_paid: 29455, currency: "inr" }],
    },
    "/invoices?subscription_id=sub_a": { items: [] },
  };
  const rp = razorpay((url) => Promise.resolve(new Response(JSON.stringify(replies[String(url).split("/v1")[1]!]))));
  assertEquals([await rp.isPaid("order_a"), await rp.isPaid("order_b")], [false, true]);
  assertEquals([await rp.isPaid("sub_a"), await rp.isPaid("sub_b")], [false, true]);
  assertEquals(await rp.firstPayment("sub_b"), { payment_id: "pay_U", amount_minor: 29455, currency: "INR" });
  assertEquals(await rp.firstPayment("sub_a"), null);
});
