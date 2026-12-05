import { type BrowserContext, expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M9-F1…F3 without the payment providers: prices per country, the success page waiting for the
// webhook (the webhook is played by applying the normalised event in the database, exactly what
// billing-webhook does after verifying a signature), and Manage subscription in Settings.
// Opening Razorpay / Paddle needs their test keys: M9-I1.

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
let users: TestUser[] = [];
const eventIds: string[] = [];

async function student(name: string, country: string, context: BrowserContext, baseURL: string) {
  const u = await createTestUser(name, "user", { ...ONBOARDED, timezone: "UTC" });
  users.push(u);
  const { error } = await adminClient().from("profiles").update({ country_code: country }).eq("id", u.id);
  if (error) throw error;
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL })));
  return u;
}

/** What billing-webhook does with a verified event: store it, then apply the normalised form. */
async function webhook(provider: "razorpay" | "paddle", event: Record<string, string>) {
  const db = adminClient();
  const eventId = `e2e-${stamp}-${eventIds.length}`;
  eventIds.push(eventId);
  const { data: stored, error } = await db.rpc("billing_record_event", { p_provider: provider, p_event_id: eventId, p_event_type: "e2e", p_payload: {} });
  if (error) throw error;
  const { error: applyError } = await db.rpc("billing_apply_event", { p_id: (stored as { id: number }).id, p_event: event });
  if (applyError) throw applyError;
}

/** A month of Gold, paid once (an order: no autopay). */
const goldMonthly = (u: TestUser, n: number) =>
  webhook("razorpay", { action: "payment_completed", user_id: u.id, price_id: "in_gold_month", order_id: `order_m${n}${stamp.replace(/\W/g, "")}`, payment_id: `pay_e2e${n}${stamp.replace(/\W/g, "")}` });

test.afterAll(async () => {
  for (const u of users) await deleteTestUser(u);
  users = [];
  if (eventIds.length) await adminClient().from("payment_events").delete().in("event_id", eventIds);
});

test("India: plans in rupees, monthly or exam pack, and top-ups", async ({ page, context, baseURL }) => {
  await student("Inika Rupee", "IN", context, baseURL!);
  await page.goto("/app/plans");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plans & top-ups");
  await expect(page.getByRole("main")).toContainText("UPI");

  const gold = page.getByTestId("plan-gold");
  await expect(gold).toContainText("₹299");
  await expect(gold).toContainText("/ month");
  await expect(gold.getByTestId("buy-in_gold_month")).toBeVisible();
  await expect(page.getByTestId("plan-platinum")).toContainText("₹599");
  await expect(page.getByTestId("plan-free").getByRole("button")).toHaveCount(0);

  await page.getByTestId("term-pack").click();
  await expect(gold).toContainText("₹799");
  await expect(gold).toContainText("300 AI credits included");
  await expect(page.getByTestId("plan-platinum")).toContainText("₹1,699");
  await expect(page.getByTestId("buy-in_platinum_exam_pack")).toBeVisible();

  // Top-ups: a slider from ₹100 to ₹500 in ₹50 steps, starting in the middle (₹300 = 110 credits).
  const topups = page.getByTestId("topups");
  await expect(topups).toContainText("₹100");
  await expect(topups).toContainText("₹500");
  await expect(page.getByTestId("topup-amount")).toHaveText("₹300");
  await expect(page.getByTestId("topup-credits")).toHaveText("110");
  const slider = page.getByTestId("topup-slider");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(page.getByTestId("topup-amount")).toHaveText("₹500");
  await expect(page.getByTestId("buy-topup")).toHaveText("Buy 185 credits");
  await page.keyboard.press("Home");
  await expect(page.getByTestId("topup-amount")).toHaveText("₹100");
  await expect(page.getByTestId("buy-topup")).toHaveText("Buy 35 credits");
});

test("a country not open yet sees prices but can't buy", async ({ page, context, baseURL }) => {
  await student("Paolo Waits", "PH", context, baseURL!);
  await page.goto("/app/plans");
  await expect(page.getByTestId("not-on-sale")).toContainText("aren't open in your country");
  await expect(page.getByTestId("plan-gold")).toContainText("$5");
  await expect(page.getByRole("main").getByRole("button", { name: /^(Get|Buy)/ })).toHaveCount(0);
});

test("the success page waits for the webhook: a top-up, then a plan", async ({ page, context, baseURL }) => {
  const u = await student("Sana Waits", "IN", context, baseURL!);

  await page.goto(`/app/plans/success?price=in_topup_inr_100&since=${Date.now() - 60_000}`);
  await expect(page.getByTestId("checkout-waiting")).toBeVisible();
  await webhook("razorpay", { action: "payment_completed", user_id: u.id, price_id: "in_topup_inr_100", order_id: `order_${stamp.replace(/\W/g, "")}`, payment_id: `pay_t${stamp.replace(/\W/g, "")}` });
  await expect(page.getByTestId("checkout-done")).toContainText("35 credits added");

  await page.goto(`/app/plans/success?price=in_gold_month&since=${Date.now()}`);
  await expect(page.getByTestId("checkout-waiting")).toBeVisible();
  await goldMonthly(u, 1);
  await expect(page.getByTestId("checkout-done")).toContainText("You're on Gold");
});

test("Settings: a month paid once shows when it ends, upgrades for the time left; Plans points there", async ({ page, context, baseURL }) => {
  const u = await student("Mohan Manage", "IN", context, baseURL!);
  await page.goto("/app/profile");
  await expect(page.getByTestId("see-plans")).toBeVisible();

  await goldMonthly(u, 2);
  await page.reload();
  const status = page.getByTestId("subscription-status");
  await expect(status).toContainText("Gold");
  await expect(status).toContainText("₹299 a month");
  await expect(status).toContainText("Paid until");
  await expect(status).toContainText("There's no autopay");
  await expect(page.getByTestId("renew-month")).toHaveCount(0); // not until its last 7 days
  await expect(page.getByTestId("cancel-subscription")).toHaveCount(0); // nothing renews, nothing to cancel
  // Upgrade: Platinum now, paying the difference for the time left (almost all of ₹300).
  await page.getByTestId("change-to-platinum").click();
  await expect(page.getByRole("dialog")).toContainText("the same end date");
  await expect(page.getByTestId("confirm-month-upgrade")).toHaveText(/Pay ₹(29[0-9]|300)/);
  await page.getByRole("dialog").getByRole("button", { name: "Not now" }).click();

  await page.goto("/app/plans");
  await expect(page.getByTestId("current-subscription")).toContainText("There's no autopay");
  await expect(page.getByTestId("plan-gold")).toContainText("Your plan");
  await expect(page.getByTestId("plan-gold")).toContainText("Paid once, no autopay");
  await expect(page.getByTestId("plan-platinum").getByRole("link", { name: "Upgrade in Settings" })).toHaveAttribute("href", "/app/profile#subscription");
});

test("a month in its last 7 days can be paid for again (renewed)", async ({ page, context, baseURL }) => {
  const u = await student("Rina Renew", "IN", context, baseURL!);
  await goldMonthly(u, 4);
  // Five days left.
  const { error } = await adminClient().from("subscriptions")
    .update({ current_period_start: new Date(Date.now() - 25 * 86_400_000).toISOString(), current_period_end: new Date(Date.now() + 5 * 86_400_000).toISOString() })
    .eq("user_id", u.id);
  if (error) throw error;
  await page.goto("/app/profile");
  await expect(page.getByTestId("subscription-status")).toContainText("pay for another month now to keep it");
  await page.getByTestId("renew-month").click();
  await expect(page).toHaveURL(/\/app\/plans/);
  await expect(page.getByTestId("buy-in_gold_month")).toHaveText("Renew Gold for a month");
});

test("Settings: an exam pack just shows when it ends", async ({ page, context, baseURL }) => {
  const u = await student("Esha Pack", "NP", context, baseURL!);
  await webhook("paddle", { action: "payment_completed", user_id: u.id, price_id: "sa_platinum_exam_pack", payment_id: `txn_${stamp.replace(/\W/g, "")}` });
  await page.goto("/app/profile");
  const status = page.getByTestId("subscription-status");
  await expect(status).toContainText("Platinum");
  await expect(status).toContainText("3-month exam pack");
  await expect(status).toContainText("It won't renew");
  await expect(page.getByTestId("cancel-subscription")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Upgrade to/ })).toHaveCount(0); // already the top plan
});

test("Settings: a Gold exam pack can be upgraded to Platinum for the days left", async ({ page, context, baseURL }) => {
  const u = await student("Gita Upgrade", "IN", context, baseURL!);
  await webhook("razorpay", { action: "payment_completed", user_id: u.id, price_id: "in_gold_exam_pack", order_id: `order_g${stamp.replace(/\W/g, "")}`, payment_id: `pay_g${stamp.replace(/\W/g, "")}` });
  await page.goto("/app/profile");
  await expect(page.getByTestId("subscription-status")).toContainText("You can upgrade it for the days left");
  await page.getByTestId("upgrade-pack-to-platinum").click();
  const dialog = page.getByRole("dialog");
  // Bought just now: almost all 90 days left, so nearly the full ₹900 difference and 480 credits.
  await expect(dialog).toContainText("Upgrade your pack to Platinum?");
  await expect(dialog).toContainText(/you pay ₹(899|900) once and get (479|480) extra credits/);
  await expect(page.getByTestId("confirm-pack-upgrade")).toHaveText(/Pay ₹(899|900)/);
  await dialog.getByRole("button", { name: "Not now" }).click();
});

test("the ladder: a monthly Gold plan can move to a 3-month pack, less the unused days", async ({ page, context, baseURL }) => {
  const u = await student("Lata Ladder", "IN", context, baseURL!);
  await goldMonthly(u, 3);

  await page.goto("/app/plans");
  await page.getByTestId("term-pack").click();
  await expect(page.getByTestId("plan-gold").getByRole("link", { name: "Get Gold pack in Settings" })).toBeVisible();
  await expect(page.getByTestId("plan-platinum").getByRole("link", { name: "Get Platinum pack in Settings" })).toBeVisible();
  await expect(page.getByTestId("plan-gold")).not.toContainText("Your plan");

  await page.goto("/app/profile");
  await page.getByTestId("switch-to-gold-pack").click();
  // Bought just now: almost the whole ₹299 month comes off the ₹799 pack.
  await expect(page.getByRole("dialog")).toContainText("Your monthly plan stops");
  await expect(page.getByTestId("confirm-pack-switch")).toHaveText(/Pay ₹50[0-9]/);
  await expect(page.getByTestId("switch-to-platinum-pack")).toHaveCount(1);
});
