import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";

// M8.7-F1: "Pick for me", against the real database function (pick_next). The Plan page was
// removed (2026-12): /app/plan now goes to the dashboard.

let user: TestUser | undefined;
test.afterEach(async () => {
  await deleteTestUser(user);
  user = undefined;
});

async function signIn(context: import("@playwright/test").BrowserContext, baseURL: string) {
  user = await createTestUser("Pia Planner", "user", { test_type: "academic", target_band: 7, timezone: "UTC" });
  await context.addCookies(user.cookies.map((c) => ({ ...c, url: baseURL })));
  return user;
}

test("No Plan in the student app: not in the nav, /app/plan goes to the dashboard", async ({ page, context, baseURL }, info) => {
  await signIn(context, baseURL!);
  await page.goto("/app/plan");
  await expect(page).toHaveURL(/\/app$/);
  if (!info.project.name.match(/mobile|ios/)) {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Plan" })).toHaveCount(0);
  }
});

test("Pick for me opens a test the student hasn't done; all done → still a test", async ({ page, context, baseURL }) => {
  const me = await signIn(context, baseURL!);
  const admin = adminClient();
  const { data: tests } = await admin.from("reading_tests").select("id, title").eq("status", "published").eq("test_type", "academic").eq("min_plan", "free");
  expect(tests?.length).toBeGreaterThan(0);
  const ids = tests!.map((t) => t.id);

  await page.goto("/app/reading");
  const pick = page.getByTestId("pick-for-me");
  await expect(pick).toContainText("Pick for me");
  await pick.click();
  await expect(page).toHaveURL(/\/app\/reading\/[0-9a-f-]{36}$/);
  const first = page.url().split("/").pop()!;
  expect(ids).toContain(first);

  // Every academic test done: it still opens one (the one done longest ago).
  await admin.from("test_attempts").insert(ids.map((id) => ({ user_id: me.id, module: "reading" as const, test_id: id, raw_score: 30, band: 7 })));
  await page.goto("/app/pick/reading_test");
  await expect(page).toHaveURL(/\/app\/reading\/[0-9a-f-]{36}$/);
  expect(ids).toContain(page.url().split("/").pop()!);

  // An unknown kind goes back to the dashboard.
  await page.goto("/app/pick/not_a_kind");
  await expect(page).toHaveURL(/\/app$/);
});
