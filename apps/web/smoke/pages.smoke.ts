import { expect, test } from "@playwright/test";

// M12-I1: what any visitor sees on production answers, renders and throws no errors.
// Read-only: no sign-in, no forms sent.

test.beforeEach(async ({ page }) => {
  // The landing intro runs once per tab; mark it seen so it doesn't cover the page.
  await page.addInitScript(() => sessionStorage.setItem("prepora-intro-seen", "1"));
});

function watchErrors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("the home page renders without errors", async ({ page }) => {
  const errors = watchErrors(page);
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/Prepora/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the sign-in page offers Google", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the app sends a visitor without a session to sign in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});

for (const path of ["/pricing", "/privacy", "/terms", "/refunds", "/cookies", "/contact", "/ielts-band-calculator", "/ielts-speaking-topics"]) {
  test(`${path} answers`, async ({ page }) => {
    const errors = watchErrors(page);
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("main").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}
