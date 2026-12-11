import { expect, test } from "@playwright/test";
import { ONBOARDED, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";

// M1-I1: the session gate end to end (middleware M1-F2, pages M1-F1/F3).

test.describe("signed out", () => {
  test("/app redirects to the login page", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
  });

  test("a deep link keeps where the person was going", async ({ page }) => {
    await page.goto("/app/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fprofile$/);
  });
});

test.describe("signed in", () => {
  let user: TestUser;

  test.beforeEach(async ({ context, baseURL }) => {
    user = await createTestUser("Asha Rao", "user", ONBOARDED);
    await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
  });

  test.afterEach(async () => {
    await deleteTestUser(user);
  });

  test("lands on /app with their name, and login sends them back to /app", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { level: 1, name: /, asha$/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Account menu for Asha Rao" })).toBeVisible();

    await page.goto("/login");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("the landing page sends them to the dashboard; public pages show Dashboard, not Start free", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);

    await page.goto("/pricing");
    const header = page.getByRole("banner");
    await expect(header.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Start free" })).toHaveCount(0);
    await expect(header.getByRole("link", { name: "Log in" })).toHaveCount(0);
    await header.getByRole("link", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test("can log out from the account menu", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Account menu for Asha Rao" }).click();
    await page.getByRole("menuitem", { name: /log out/i }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/app");
    await expect(page).toHaveURL(/\/login$/);
  });
});

// M12-F2: a session Auth no longer accepts (here: the user was deleted) must end at /login, with
// the auth cookies cleared, instead of bouncing between /app and /login.
test("a dead session ends at /login instead of looping", async ({ context, baseURL, page }) => {
  const user = await createTestUser("Dev Loop", "user", ONBOARDED);
  await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
  await deleteTestUser(user);

  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();

  // The old cookies don't come back to haunt the next visit.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/login$/);
  const left = (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.value);
  expect(left).toEqual([]);
});
