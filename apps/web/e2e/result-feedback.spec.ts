import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M12-F3 (migration 20270120090000_result_feedback.sql): "Was this band accurate?" under a result
// saves one rating per result, with the band read from the database; only the owner can rate it.
// "Send feedback" in the account menu saves a note with the page it came from.

const stamp = Date.now();
let users: TestUser[] = [];
let taskId: string;

test.beforeAll(async () => {
  const { data, error } = await adminClient()
    .from("writing_tasks")
    .insert({ task_no: 2, title: `E2E feedback essay ${stamp}`, prompt: "Discuss both views.", status: "published" as const, plan_override: "free" as const }, { defaultToNull: false })
    .select("id")
    .single();
  if (error) throw error;
  taskId = data.id;
});

test.afterEach(async () => {
  const db = adminClient();
  for (const u of users) {
    await db.from("result_feedback").delete().eq("user_id", u.id);
    await db.from("writing_submissions").delete().eq("user_id", u.id);
    await deleteTestUser(u).catch(() => {});
  }
  users = [];
});

test.afterAll(async () => {
  await adminClient().from("writing_tasks").delete().eq("id", taskId);
});

async function signIn(context: import("@playwright/test").BrowserContext, baseURL: string, name: string) {
  const u = await createTestUser(name, "user", ONBOARDED);
  users.push(u);
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL })));
  return u;
}

test("a student rates their Writing band; only the owner can", async ({ page, context, baseURL }) => {
  const u = await signIn(context, baseURL!, "E2E Rate band");
  const db = adminClient();
  const { data: sub } = await db
    .from("writing_submissions")
    .insert({
      user_id: u.id,
      task_id: taskId,
      input_mode: "typed" as const,
      text: "My answer.",
      word_count: 2,
      scores: { ta: 6, cc: 6, lr: 6, gra: 6 },
      band: 6,
      feedback: { detail: "summary", summary: "Ok.", corrections_count: 0 },
    })
    .select("id")
    .single()
    .throwOnError();

  await page.goto(`/app/writing/submissions/${sub!.id}`);
  const box = page.getByTestId("rate-result");
  await expect(box.getByText("Was this band accurate?")).toBeVisible();

  await box.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByTestId("rate-result-saved")).toContainText("glad it was right");

  // Changing the answer updates the same row.
  await box.getByRole("button", { name: "No" }).click();
  await box.getByRole("button", { name: "Too high" }).click();
  await box.getByRole("textbox").fill("Felt like a 5.");
  await box.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("rate-result-saved")).toContainText("fairer");

  const { data: rows } = await db.from("result_feedback").select("kind, target_id, band_shown, rating, reason, note").eq("user_id", u.id).throwOnError();
  expect(rows).toEqual([{ kind: "writing_submission", target_id: sub!.id, band_shown: 6, rating: "down", reason: "too_high", note: "Felt like a 5." }]);

  // The saved answer shows again after a reload.
  await page.reload();
  await expect(page.getByTestId("rate-result").getByRole("button", { name: "No" })).toHaveAttribute("aria-pressed", "true");

  // Someone else can't rate it, and can't read the row.
  const other = await createTestUser("E2E Rate other", "user", ONBOARDED);
  users.push(other);
  const denied = await other.client.rpc("rate_result", { p_kind: "writing_submission", p_target_id: sub!.id, p_rating: "up" });
  expect(denied.error?.code).toBe("P0002");
  const { data: seen } = await other.client.from("result_feedback").select("id");
  expect(seen).toEqual([]);
});

test("Send feedback saves a note with the page it came from", async ({ page, context, baseURL }) => {
  const u = await signIn(context, baseURL!, "E2E Send feedback");
  await page.goto("/app");
  await page.getByRole("button", { name: /account menu/i }).click();
  await page.getByRole("menuitem", { name: "Send feedback" }).click();
  await expect(page).toHaveURL(/\/app\/feedback\?from=%2Fapp/);

  await page.getByLabel("What's on your mind?").fill("The timer is hard to see.");
  await page.getByRole("button", { name: "Send feedback", exact: true }).click();
  await expect(page.getByTestId("feedback-sent")).toBeVisible();

  const { data: rows } = await adminClient().from("result_feedback").select("kind, target_id, note, page, screenshot_path").eq("user_id", u.id).throwOnError();
  expect(rows).toEqual([{ kind: "general", target_id: null, note: "The timer is hard to see.", page: "/app", screenshot_path: null }]);
});
