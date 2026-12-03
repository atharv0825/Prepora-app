import { expect, test } from "@playwright/test";
import { createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11-F3: installable (manifest + icons), works offline (the service worker shows /offline.html
// when a page can't load), and the install card in the app. The "new version available" notice
// needs two deployed versions; it's checked by hand on staging.

test.use({ serviceWorkers: "allow" });

test("the manifest and its icons are served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({ short_name: "Prepora", start_url: "/app", display: "standalone" });
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toEqual(["any", "any", "maskable"]);
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  expect((await request.get("/icons/apple-touch-icon.png")).ok()).toBe(true);

  const sw = await request.get("/sw.js");
  expect(sw.headers()["content-type"]).toContain("javascript");
  expect(await sw.text()).toContain("prepora-offline-");
});

test("with no connection, a page shows the offline screen", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first visit installs the worker; a reload puts the page under its control.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.goto("/pricing").catch(() => {});
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeHidden();
});

test.describe("install card", () => {
  // A cookie choice made, but the install card not dismissed yet.
  test.use({ storageState: { cookies: [], origins: [] } });
  let user: TestUser | undefined;
  test.afterEach(async () => {
    await deleteTestUser(user);
    user = undefined;
  });

  test("shows when the browser offers installing, and Not now hides it", async ({ page, context, baseURL }) => {
    user = await createTestUser("E2E Installer", "user", ONBOARDED);
    await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
    await context.addInitScript(() => localStorage.setItem("prepora:cookie-consent", "essential"));
    await page.goto("/app");
    await page.waitForLoadState("networkidle"); // the card listens once the page is interactive
    // What Chrome does when the app can be installed.
    await page.evaluate(() => {
      const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      });
      window.dispatchEvent(e);
    });
    const card = page.getByRole("region", { name: "Install Prepora" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: "Install" })).toBeVisible();
    await card.getByRole("button", { name: "Not now" }).click();
    await expect(card).toBeHidden();
    await page.reload();
    await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt")));
    await expect(page.getByRole("region", { name: "Install Prepora" })).toBeHidden();
  });
});
