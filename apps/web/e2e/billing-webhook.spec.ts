import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, localSupabase, ONBOARDED, type TestUser } from "./support/local-supabase";

// M9-I1: billing-webhook end to end with signed, provider-shaped payloads, for both providers:
// signature check → stored → normalised → applied (plan, subscription, credits). It covers what
// can run without the providers; checkout itself, and the flows where Prepora calls a provider
// (Razorpay plan replacement, monthly → pack), are checked by hand in test mode / sandbox.
//
// The edge runtime must know these two test secrets. CI writes them to supabase/functions/.env;
// locally: supabase functions serve --env-file <a file with them>. Otherwise the tests skip.

const SECRETS = { razorpay: "e2e-razorpay-webhook-secret", paddle: "e2e-paddle-webhook-secret" };
type Provider = keyof typeof SECRETS;

const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ref = (prefix: string, name: string) => `${prefix}_e2e${name}${run}`;
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const iso = (sec: number) => new Date(sec * 1000).toISOString();

const users: TestUser[] = [];
const eventIds: string[] = [];
let sent = 0;
let ready = false;

/** Signs the body the way the provider does and posts it to the function. */
async function post(provider: Provider, body: object, eventId: string, secret = SECRETS[provider]) {
  const raw = JSON.stringify(body);
  const hex = (s: string) => createHmac("sha256", secret).update(s).digest("hex");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (provider === "razorpay") {
    headers["x-razorpay-signature"] = hex(raw);
    headers["x-razorpay-event-id"] = eventId;
  } else {
    const ts = now();
    headers["paddle-signature"] = `ts=${ts};h1=${hex(`${ts}:${raw}`)}`;
  }
  const res = await fetch(`${localSupabase().url}/functions/v1/billing-webhook`, { method: "POST", headers, body: raw });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

const nextId = () => {
  const id = `e2e-wh-${run}-${sent++}`;
  eventIds.push(id);
  return id;
};

async function razorpay(event: string, entities: Record<string, object>, id = nextId()) {
  const payload = Object.fromEntries(Object.entries(entities).map(([k, entity]) => [k, { entity }]));
  const res = await post("razorpay", { event, payload }, id);
  expect(res.status, `${event}: ${JSON.stringify(res.body)}`).toBe(200);
  return res.body;
}

async function paddle(eventType: string, data: object, id = nextId()) {
  const res = await post("paddle", { event_id: id, event_type: eventType, data }, id);
  expect(res.status, `${eventType}: ${JSON.stringify(res.body)}`).toBe(200);
  return res.body;
}

async function student(name: string): Promise<TestUser> {
  const u = await createTestUser(name, "user", ONBOARDED);
  users.push(u);
  return u;
}

const plan = async (u: TestUser) => (await adminClient().from("profiles").select("plan").eq("id", u.id).single()).data?.plan;
const sub = async (id: string) =>
  (await adminClient().from("subscriptions").select("plan_id, status, cancel_at_period_end, scheduled_price_id, current_period_end").eq("provider_subscription_id", id).single()).data;
async function credits(u: TestUser, source: "monthly" | "topup" | "exam_pack") {
  const { data } = await adminClient().from("credit_buckets").select("remaining").eq("user_id", u.id).eq("source", source);
  // The Free plan's own monthly bucket (8) isn't part of what was bought.
  return (data ?? []).reduce((sum, b) => sum + b.remaining, 0) - (source === "monthly" ? 8 : 0);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // A correctly signed but empty event: 401 = the runtime has other secrets.
  const probe = await post("razorpay", {}, `probe-${run}`).catch(() => null);
  ready = probe !== null && probe.status !== 401 && probe.status < 500;
});
test.beforeEach(() => test.skip(!ready, "billing-webhook doesn't have the e2e webhook secrets (see the note at the top)"));

test.afterAll(async () => {
  for (const u of users) await deleteTestUser(u);
  if (eventIds.length) await adminClient().from("payment_events").delete().in("event_id", eventIds);
});

test("a wrong signature is refused and nothing is stored", async () => {
  for (const provider of ["razorpay", "paddle"] as const) {
    const id = `e2e-wh-${run}-bad-${provider}`;
    const res = await post(provider, { event: "order.paid", event_type: "transaction.completed", event_id: id, data: {} }, id, "not-the-secret");
    expect(res.status).toBe(401);
    const { data } = await adminClient().from("payment_events").select("id").eq("event_id", id);
    expect(data).toEqual([]);
  }
});

test("Razorpay monthly: buy, duplicate webhook, renew, failed payment, cancel", async () => {
  const u = await student("Rhea Razorpay");
  const id = ref("sub", "M");
  const start = now() - 60;
  const subscription = (status: string, from = start) => ({
    id,
    status,
    current_start: from,
    current_end: from + 30 * DAY,
    notes: { user_id: u.id, price_id: "in_gold_month" },
  });
  const payment = (n: number) => ({ id: ref("pay", `M${n}`), amount: 29900, currency: "INR" });

  // Buy.
  await razorpay("subscription.activated", { subscription: subscription("active") });
  const chargeId = nextId();
  await razorpay("subscription.charged", { subscription: subscription("active"), payment: payment(1) }, chargeId);
  expect(await plan(u)).toBe("gold");
  expect(await credits(u, "monthly")).toBe(100);

  // The same webhook again changes nothing.
  const again = await razorpay("subscription.charged", { subscription: subscription("active"), payment: payment(1) }, chargeId);
  expect(again.duplicate).toBe(true);
  expect(await credits(u, "monthly")).toBe(100);

  // Renewal: the next period is paid.
  const firstEnd = (await sub(id))!.current_period_end;
  await razorpay("subscription.charged", { subscription: subscription("active", start + 30 * DAY), payment: payment(2) });
  expect(Date.parse((await sub(id))!.current_period_end)).toBeGreaterThan(Date.parse(firstEnd));
  expect(await credits(u, "monthly")).toBe(200);

  // A failed payment: the attempt itself is ignored; "pending" keeps the plan in its grace period.
  await razorpay("payment.failed", { payment: { id: ref("pay", "Mx"), notes: { user_id: u.id } } });
  await razorpay("subscription.pending", { subscription: subscription("pending", start + 30 * DAY) });
  expect((await sub(id))!.status).toBe("past_due");
  expect(await plan(u)).toBe("gold");

  // Cancelled (by support or at the provider): back to Free.
  await razorpay("subscription.cancelled", { subscription: subscription("cancelled", start + 30 * DAY) });
  expect(["cancelled", "expired"]).toContain((await sub(id))!.status);
  expect(await plan(u)).toBe("free");
});

test("Razorpay monthly, paid once (no autopay): an order gives a month that doesn't renew; paying again adds a month", async () => {
  const u = await student("Mina Month");
  const order = (name: string) => ({
    order: { id: ref("order", name), amount_paid: 29900, currency: "INR", notes: { user_id: u.id, price_id: "in_gold_month" } },
    payment: { id: ref("pay", name), order_id: ref("order", name), amount: 29900, currency: "INR" },
  });

  await razorpay("order.paid", order("O1"));
  expect(await plan(u)).toBe("gold");
  expect(await credits(u, "monthly")).toBe(100);
  const first = await sub(ref("order", "O1"));
  expect(first?.status).toBe("active");
  expect(first?.cancel_at_period_end).toBe(true);

  await razorpay("order.paid", order("O2"));
  const longer = await sub(ref("order", "O1"));
  expect(Date.parse(longer!.current_period_end) - Date.parse(first!.current_period_end)).toBeGreaterThan(27 * DAY * 1000);
  expect(await credits(u, "monthly")).toBe(200);
});

test("Razorpay: retries exhausted (halted) ends the plan", async () => {
  const u = await student("Hari Halted");
  const subscription = { id: ref("sub", "H"), status: "active", current_start: now() - 60, current_end: now() + 30 * DAY, notes: { user_id: u.id, price_id: "in_platinum_month" } };
  await razorpay("subscription.charged", { subscription, payment: { id: ref("pay", "H"), amount: 59900, currency: "INR" } });
  expect(await plan(u)).toBe("platinum");
  await razorpay("subscription.halted", { subscription: { ...subscription, status: "halted" } });
  expect(await plan(u)).toBe("free");
});

test("Razorpay one-time: exam pack, top-up, partial and full refund", async () => {
  const u = await student("Omi Onetime");
  const order = (name: string, price: string, amount: number) => ({
    order: { id: ref("order", name), amount_paid: amount, currency: "INR", notes: { user_id: u.id, price_id: price } },
    payment: { id: ref("pay", name), order_id: ref("order", name), amount, currency: "INR" },
  });

  await razorpay("order.paid", order("P", "in_gold_exam_pack", 79900));
  expect(await plan(u)).toBe("gold");
  expect(await credits(u, "exam_pack")).toBe(300);

  await razorpay("order.paid", order("T", "in_topup_inr_100", 10000));
  expect(await credits(u, "topup")).toBe(35);

  // A partial (goodwill) refund keeps the credits; a full one removes what's unspent.
  await razorpay("refund.processed", { refund: { payment_id: ref("pay", "T"), amount: 2000, currency: "INR" } });
  expect(await credits(u, "topup")).toBe(35);
  await razorpay("refund.processed", { refund: { payment_id: ref("pay", "T"), amount: 10000, currency: "INR" } });
  expect(await credits(u, "topup")).toBe(0);
});

test("Paddle monthly: buy, renew, upgrade, downgrade, failed payment, cancel, duplicate", async () => {
  const db = adminClient();
  // subscription.updated names the new plan by Paddle's price id (made on first use in production).
  const priceIds: Record<string, string> = {};
  for (const price of ["sa_gold_month", "sa_platinum_month"]) {
    const { data } = await db.from("prices").select("provider_price_id").eq("id", price).single();
    priceIds[price] = data?.provider_price_id ?? `pri_e2e_${price}`;
    if (!data?.provider_price_id) await db.from("prices").update({ provider_price_id: priceIds[price] }).eq("id", price);
  }

  const u = await student("Pema Paddle");
  const id = ref("sub", "PD");
  const start = now() - 60;
  const custom_data = { user_id: u.id, price_id: "sa_gold_month" };
  const period = (from: number) => ({ starts_at: iso(from), ends_at: iso(from + 30 * DAY) });
  const paid = (n: number, from: number) => ({
    id: ref("txn", `PD${n}`),
    subscription_id: id,
    custom_data,
    billing_period: period(from),
    details: { totals: { grand_total: "400", currency_code: "USD" } },
  });
  const updated = (price: string, status = "active", extra: object = {}) => ({
    id,
    status,
    custom_data,
    items: [{ price: { id: priceIds[price] } }],
    current_billing_period: period(start + 30 * DAY),
    ...extra,
  });

  // Buy, then the same webhook again.
  await paddle("transaction.completed", paid(1, start));
  expect(await plan(u)).toBe("gold");
  expect(await credits(u, "monthly")).toBe(100);
  const dupId = eventIds.at(-1)!;
  expect((await paddle("transaction.completed", paid(1, start), dupId)).duplicate).toBe(true);
  expect(await credits(u, "monthly")).toBe(100);

  // Renew.
  await paddle("transaction.completed", paid(2, start + 30 * DAY));
  expect(await credits(u, "monthly")).toBe(200);

  // Upgrade: Platinum at once, with extra credits for the days left (most of this period: ≤ 160).
  await paddle("subscription.updated", updated("sa_platinum_month"));
  expect(await plan(u)).toBe("platinum");
  const afterUpgrade = await credits(u, "monthly");
  expect(afterUpgrade).toBeGreaterThan(200);
  expect(afterUpgrade).toBeLessThanOrEqual(360);

  // Downgrade: stays Platinum until the period ends.
  await paddle("subscription.updated", updated("sa_gold_month"));
  expect(await plan(u)).toBe("platinum");
  expect((await sub(id))!.scheduled_price_id).toBe("sa_gold_month");

  // A failed renewal, then cancellation.
  await paddle("subscription.past_due", updated("sa_platinum_month", "past_due"));
  expect((await sub(id))!.status).toBe("past_due");
  expect(await plan(u)).toBe("platinum");
  await paddle("subscription.canceled", updated("sa_platinum_month", "canceled"));
  expect(await plan(u)).toBe("free");
});

test("Paddle one-time: exam pack, then a refund", async () => {
  const u = await student("Ola Onepack");
  const txn = ref("txn", "PK");
  await paddle("transaction.completed", {
    id: txn,
    custom_data: { user_id: u.id, price_id: "sa_platinum_exam_pack" },
    details: { totals: { grand_total: "2199", currency_code: "USD" } },
  });
  expect(await plan(u)).toBe("platinum");
  expect(await credits(u, "exam_pack")).toBe(780);

  const adjustment = { action: "refund", transaction_id: txn, totals: { total: "2199", currency_code: "USD" } };
  await paddle("adjustment.created", { ...adjustment, status: "pending_approval" });
  expect(await credits(u, "exam_pack")).toBe(780); // not approved yet
  await paddle("adjustment.updated", { ...adjustment, status: "approved" });
  expect(await credits(u, "exam_pack")).toBe(0);
});

test("cancelling a subscription that was never recorded is accepted, not retried", async () => {
  const u = await student("Nia Never");
  const result = await razorpay("subscription.cancelled", {
    subscription: { id: ref("sub", "NV"), status: "cancelled", notes: { user_id: u.id, price_id: "in_platinum_month" } },
  });
  expect(result.result).toBe("unknown_subscription");
  expect(await plan(u)).toBe("free");
});
