import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11.5-B2/F2: a student redeems a credits promo code on the Plans page; the credits show at once;
// the same code again, an unknown code and a discount code each get their own message. The rules
// in detail: supabase/tests/database/m11_5_promo_codes.test.sql.

let user: TestUser | undefined;
const codes: string[] = [];
const stamp = Date.now().toString(36).toUpperCase();

test.afterEach(async () => {
  await deleteTestUser(user);
  user = undefined;
  const db = adminClient();
  const { data } = await db.from("promo_codes").select("id").in("code", codes);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length) {
    await db.from("promo_redemptions").delete().in("promo_id", ids);
    await db.from("promo_codes").delete().in("id", ids);
  }
});

test("Have a promo code? A credits code adds credits once; other codes say why not", async ({ page, context, baseURL }) => {
  const db = adminClient();
  const credits = `E2E-${stamp}`;
  const discount = `E2EOFF-${stamp}`;
  codes.push(credits, discount);
  const { error } = await db.from("promo_codes").insert([
    { code: credits, kind: "credits", credits: 25, credit_days: 30 },
    { code: discount, kind: "percent", percent_off: 10 },
  ]);
  if (error) throw error;

  user = await createTestUser("E2E Promo", "user", ONBOARDED);
  await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
  await page.goto("/app/plans");
  await page.getByRole("button", { name: "Have a promo code?" }).click();
  const box = page.getByTestId("promo-box");
  const input = box.getByLabel("Promo code");

  await input.fill(credits.toLowerCase());
  await box.getByRole("button", { name: "Apply" }).click();
  await expect(box.getByRole("status")).toContainText("25 credits added");
  const { data: buckets } = await db.from("credit_buckets").select("granted, source").eq("user_id", user.id).eq("source", "promo");
  expect(buckets).toEqual([{ granted: 25, source: "promo" }]);

  await input.fill(credits);
  await box.getByRole("button", { name: "Apply" }).click();
  await expect(box.getByRole("alert")).toContainText("You've already used that code.");

  await input.fill("NOSUCHCODE");
  await box.getByRole("button", { name: "Apply" }).click();
  await expect(box.getByRole("alert")).toContainText("That code doesn't exist.");

  await input.fill(discount);
  await box.getByRole("button", { name: "Apply" }).click();
  await expect(box.getByRole("alert")).toContainText("enter it at checkout");
});
