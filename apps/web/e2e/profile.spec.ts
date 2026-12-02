import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// The profile page: account, practice streak and subscription cards, lifetime progress below,
// and the name edited in place (pencil, then tick).

let user: TestUser;

test.beforeEach(async ({ context, baseURL }) => {
  user = await createTestUser("Pia Profile", "user", { ...ONBOARDED, timezone: "UTC" });
  await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
});

test.afterEach(async () => {
  await deleteTestUser(user);
});

test("shows the three cards and the subscription, with nothing wider than the window", async ({ page }) => {
  await page.goto("/app/profile");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your profile");
  const account = page.getByRole("region", { name: "Your account" });
  const streak = page.getByRole("region", { name: "Practice streak" });
  const subscription = page.getByRole("region", { name: "Subscription" });
  await expect(account).toContainText(user.email);
  await expect(subscription).toContainText("Free");
  const lifetime = page.getByRole("region", { name: "Lifetime progress" });
  await expect(lifetime).toContainText("0 scored practices so far.");
  await expect(lifetime.getByRole("listitem")).toHaveCount(4);

  const boxes = await Promise.all([account, streak, lifetime, subscription].map(async (l) => (await l.boundingBox())!));
  const [a, b, c, d] = boxes as [(typeof boxes)[number], (typeof boxes)[number], (typeof boxes)[number], (typeof boxes)[number]];
  if (page.viewportSize()!.width >= 768) {
    // One row: account, streak, lifetime progress, left to right; the subscription underneath.
    expect(Math.abs(a.y - b.y) + Math.abs(b.y - c.y)).toBeLessThan(2);
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    expect(d.y).toBeGreaterThan(a.y + a.height - 1);
  } else {
    expect(b.y).toBeGreaterThan(a.y);
    expect(c.y).toBeGreaterThan(b.y);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("the name is edited with the pencil and saved with the tick", async ({ page }) => {
  await page.goto("/app/profile");
  const account = page.getByRole("region", { name: "Your account" });

  // Escape leaves it unchanged.
  await account.getByRole("button", { name: "Edit your name" }).click();
  await account.getByRole("textbox", { name: "Name" }).fill("Not Saved");
  await account.getByRole("textbox", { name: "Name" }).press("Escape");
  await expect(account).toContainText("Pia Profile");

  // An empty name is refused and the field stays open.
  await account.getByRole("button", { name: "Edit your name" }).click();
  await account.getByRole("textbox", { name: "Name" }).fill("   ");
  await account.getByRole("button", { name: "Save name" }).click();
  await expect(account.getByRole("alert")).toBeVisible();

  await account.getByRole("textbox", { name: "Name" }).fill("Pia Renamed");
  await account.getByRole("button", { name: "Save name" }).click();
  await expect(account.getByRole("button", { name: "Edit your name" })).toBeVisible();
  await expect(account).toContainText("Pia Renamed");
  const { data } = await adminClient().from("profiles").select("full_name").eq("id", user.id).single();
  expect(data?.full_name).toBe("Pia Renamed");
});
