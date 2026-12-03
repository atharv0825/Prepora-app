import { expect, test } from "@playwright/test";

// M11-F1: the cookie notice asks once, remembers the choice, and /cookies can ask again; the public
// account deletion page explains how to delete an account.

test.describe("cookie notice", () => {
  // No choice made yet (playwright.config.ts sets one for every other test).
  test.use({ storageState: { cookies: [], origins: [] } });

  test("asks once, remembers the choice, and /cookies asks again", async ({ page }) => {
    await page.goto("/");
    const notice = page.getByRole("region", { name: "Cookie notice" });
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "Essential only" }).click();
    await expect(notice).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("prepora:cookie-consent"))).toBe("essential");

    await page.reload();
    await expect(page.getByRole("region", { name: "Cookie notice" })).toBeHidden();

    await page.goto("/cookies");
    await expect(page.getByRole("heading", { name: "Cookies", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Change your cookie choice" }).click();
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "Accept analytics" }).click();
    await expect(notice).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("prepora:cookie-consent"))).toBe("analytics");
  });
});

test("the footer links the Cookies page; the account deletion page explains how", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Cookies" }).click();
  await expect(page).toHaveURL(/\/cookies$/);

  await page.goto("/account/delete");
  await expect(page.getByRole("heading", { name: "Delete your Prepora account", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/app/settings");
});
