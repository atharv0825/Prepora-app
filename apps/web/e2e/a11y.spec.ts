import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11-F4: automated accessibility checks (axe-core, WCAG 2 A and AA) on the public pages and the
// main pages of the app, in light mode. Serious and critical problems fail the test; each one is
// listed with the elements it was found on.

async function check(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const report = bad.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 5).map((n) => `    ${n.target.join(" ")}  ${n.failureSummary?.split("\n")[1] ?? ""}`).join("\n")}`);
  expect(report, `${path}\n${report.join("\n")}`).toEqual([]);
}

const PUBLIC = ["/", "/pricing", "/ielts-band-calculator", "/ielts-speaking-topics", "/login", "/privacy", "/cookies", "/contact"];
for (const path of PUBLIC) {
  test(`public page ${path} has no serious accessibility problems`, async ({ page }) => {
    await check(page, path);
  });
}

test.describe("signed-in pages", () => {
  let user: TestUser | undefined;
  test.afterEach(async () => {
    await deleteTestUser(user);
    user = undefined;
  });

  const APP = ["/app", "/app/reading", "/app/listening", "/app/writing", "/app/speaking", "/app/mock", "/app/plan", "/app/profile", "/app/credits", "/app/settings", "/app/plans", "/app/invite"];
  for (const path of APP) {
    test(`${path} has no serious accessibility problems`, async ({ page, context, baseURL }) => {
      user = await createTestUser("E2E Axe", "user", { ...ONBOARDED, timezone: "UTC" });
      await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL! })));
      await check(page, path);
    });
  }
});

test("keyboard: the first Tab reaches Skip to content, which moves focus into the page", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari doesn't Tab to links by default");
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible(); // shown while focused
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await page.keyboard.press("Tab");
  // The next stop is inside the main content, not back in the header.
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#main")))).toBe(true);
});
