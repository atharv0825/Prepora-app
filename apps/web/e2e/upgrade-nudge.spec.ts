import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// Free students see a way to the plans: a strip under the header on every app page and a card on
// the dashboard. Closing either closes both, also on the next page; a full refresh brings them
// back. Paid students see neither.

const users: TestUser[] = [];
test.afterAll(async () => {
  await Promise.all(users.map((u) => deleteTestUser(u)));
});

test("Free: the strip and the dashboard card; closing one closes both until a full refresh", async ({ page, context, baseURL }) => {
  const u = await createTestUser("E2E Nudge Free", "user", { ...ONBOARDED, timezone: "UTC" });
  users.push(u);
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL! })));
  await page.goto("/app");
  const banner = page.getByTestId("upgrade-banner");
  const card = page.getByTestId("upgrade-card");
  await expect(banner.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/app/plans");
  await expect(card.getByRole("link", { name: /See plans/ })).toHaveAttribute("href", "/app/plans");
  await page.screenshot({ path: test.info().outputPath("dashboard.png") });

  // Closing the card closes the strip too, and they stay closed on the next page.
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toBeHidden();
  await expect(banner).toBeHidden();
  // An in-app link (the dashboard's Reading tile): no full reload.
  await page.locator('main a[href="/app/reading"]').first().click();
  await expect(page).toHaveURL(/\/app\/reading/);
  await expect(page.getByTestId("upgrade-banner")).toHaveCount(0);

  // A full refresh: back again. Closing the strip closes the card too.
  await page.goto("/app");
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Close" }).click();
  await expect(banner).toBeHidden();
  await expect(card).toBeHidden();
});

test("Gold: no upgrade strip or card", async ({ page, context, baseURL }) => {
  const u = await createTestUser("E2E Nudge Gold", "user", { ...ONBOARDED, timezone: "UTC" });
  users.push(u);
  await adminClient().from("profiles").update({ plan: "gold" }).eq("id", u.id);
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL! })));
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("upgrade-banner")).toHaveCount(0);
  await expect(page.getByTestId("upgrade-card")).toHaveCount(0);
});
