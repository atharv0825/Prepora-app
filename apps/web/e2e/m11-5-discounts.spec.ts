import { type BrowserContext, expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, localSupabase, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11.5-B3: discount codes at checkout, without the payment providers (their keys aren't in CI):
//   * the code is checked against the price shown and the new price appears; refusals say why;
//   * monthly plans have no discount field (one-time purchases only);
//   * a code that makes the purchase free goes all the way through create-checkout: the credits
//     are granted at once, no payment window;
//   * a paid checkout that can't reach the provider gives back the use it held.
// Holding, paying and the webhook's part: supabase/tests/database/m11_5_promo_checkout.test.sql and
// supabase/functions/_shared/billing_test.ts. Real Razorpay / Paddle: manual (M11.5-I1, test mode).

const { url } = localSupabase();
const stamp = Date.now().toString(36).toUpperCase();
const codes: string[] = [];
let user: TestUser | undefined;

async function indianStudent(context: BrowserContext, baseURL: string) {
  user = await createTestUser("E2E Discount", "user", { ...ONBOARDED, timezone: "UTC" });
  await adminClient().from("profiles").update({ country_code: "IN" }).eq("id", user.id);
  await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL })));
  return user;
}

type PromoRow = {
  code: string;
  kind: "credits" | "percent" | "fixed";
  percent_off?: number;
  credits?: number;
  credit_days?: number;
  product_kinds?: string[];
  max_uses?: number;
};

async function code(row: PromoRow) {
  const { error } = await adminClient().from("promo_codes").insert(row);
  if (error) throw error;
  codes.push(row.code);
  return row.code;
}

test.afterEach(async () => {
  const db = adminClient();
  const { data } = await db.from("promo_codes").select("id").in("code", codes);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length) {
    await db.from("promo_redemptions").delete().in("promo_id", ids);
    await db.from("promo_codes").delete().in("id", ids);
  }
  await deleteTestUser(user);
  user = undefined;
});

test("a discount code shows the new price on a top-up; refusals say why; monthly plans have no code field", async ({ page, context, baseURL }) => {
  const ten = await code({ code: `TEN-${stamp}`, kind: "percent", percent_off: 10 });
  const credits = await code({ code: `CRED-${stamp}`, kind: "credits", credits: 5, credit_days: 30 });
  await indianStudent(context, baseURL!);
  await page.goto("/app/plans");

  const topups = page.getByTestId("topups");
  await expect(page.getByTestId("topup-amount")).toHaveText("₹300");
  await topups.getByRole("button", { name: "Have a discount code?" }).click();
  const input = topups.getByLabel("Discount code");
  await input.fill(credits);
  await topups.getByRole("button", { name: "Apply" }).click();
  await expect(topups.getByRole("alert")).toContainText("That code gives credits");
  await input.fill(ten.toLowerCase());
  await topups.getByRole("button", { name: "Apply" }).click();
  await expect(topups.getByTestId("discount-applied")).toContainText("₹270");
  await expect(topups.getByTestId("discount-applied")).toContainText("₹300");

  // Monthly plans: no discount field next to their buttons.
  await expect(page.getByTestId("buy-in_gold_month")).toBeVisible();
  const monthlyCard = page.getByRole("listitem").filter({ has: page.getByTestId("buy-in_gold_month") });
  await expect(monthlyCard.getByRole("button", { name: "Have a discount code?" })).toHaveCount(0);
});

test("a 100% code on a top-up is granted at once, with nothing to pay", async ({ page, context, baseURL }) => {
  let up = false;
  try {
    up = (await fetch(`${url}/functions/v1/health`, { signal: AbortSignal.timeout(5_000) })).ok;
  } catch {
    up = false;
  }
  if (!up && process.env.CI) throw new Error("Edge Functions are not running");
  test.skip(!up, "Edge Functions not running: start them with `supabase functions serve`");

  const free = await code({ code: `FREE-${stamp}`, kind: "percent", percent_off: 100, product_kinds: ["topup"] });
  const u = await indianStudent(context, baseURL!);
  await page.goto("/app/plans");
  const topups = page.getByTestId("topups");
  await topups.getByRole("button", { name: "Have a discount code?" }).click();
  await topups.getByLabel("Discount code").fill(free);
  await topups.getByRole("button", { name: "Apply" }).click();
  await expect(topups.getByTestId("discount-applied")).toContainText("free with this code");
  await topups.getByRole("button", { name: "Get it free" }).click();
  await expect(page.getByText("Credits added with your code. Nothing to pay.")).toBeVisible();

  const db = adminClient();
  await expect
    .poll(async () => (await db.from("credit_buckets").select("granted").eq("user_id", u.id).eq("source", "topup")).data?.map((b) => b.granted))
    .toEqual([110]);
  const { data: uses } = await db.from("promo_redemptions").select("status, amount_saved_minor, order_ref").eq("user_id", u.id);
  expect(uses).toEqual([{ status: "paid", amount_saved_minor: 30000, order_ref: "free" }]);
});

test("a paid checkout that can't reach the provider gives the held use back", async ({ context, baseURL }) => {
  let up = false;
  try {
    up = (await fetch(`${url}/functions/v1/health`, { signal: AbortSignal.timeout(5_000) })).ok;
  } catch {
    up = false;
  }
  test.skip(!up, "Edge Functions not running");
  const ten = await code({ code: `HOLD-${stamp}`, kind: "percent", percent_off: 10, max_uses: 1 });
  const u = await indianStudent(context, baseURL!);
  const res = await fetch(`${url}/functions/v1/create-checkout`, {
    method: "POST",
    headers: { apikey: localSupabase().publishableKey, "content-type": "application/json", authorization: `Bearer ${u.accessToken}` },
    body: JSON.stringify({ price_id: "in_topup_inr_300", promo_code: ten }),
  });
  if (res.ok) test.skip(true, "Razorpay test keys are set here: the checkout really opened");
  const { data: uses } = await adminClient().from("promo_redemptions").select("id").eq("user_id", u.id);
  expect(uses).toEqual([]);
});
