import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, localSupabase, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11-F5 Settings: email preferences are saved, "Download my data" gives the JSON export, and
// deleting the account needs DELETE typed, then signs out and the account is gone (M11-B1).

const { url } = localSupabase();
let users: TestUser[] = [];

async function signIn(context: import("@playwright/test").BrowserContext, baseURL: string, name: string, role: "user" | "admin" = "user") {
  const u = await createTestUser(name, role, ONBOARDED);
  users.push(u);
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL })));
  return u;
}

test.afterEach(async () => {
  for (const u of users) await deleteTestUser(u).catch(() => {});
  users = [];
});

test("the account menu opens Settings; email preferences are saved", async ({ page, context, baseURL }) => {
  const u = await signIn(context, baseURL!, "E2E Settings");
  await page.goto("/app");
  await page.getByRole("button", { name: /account menu/i }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);

  const news = page.getByRole("switch", { name: "News and offers" });
  const reminders = page.getByRole("switch", { name: "Study reminders" });
  await expect(reminders).toHaveAttribute("aria-checked", "true");
  await expect(news).toHaveAttribute("aria-checked", "false");
  await news.click();
  await expect(news).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(async () => (await adminClient().from("profiles").select("email_product_news").eq("id", u.id).single()).data?.email_product_news)
    .toBe(true);
  await page.reload();
  await expect(page.getByRole("switch", { name: "News and offers" })).toHaveAttribute("aria-checked", "true");
});

test("Download my data gives the JSON export", async ({ page, context, baseURL }) => {
  const u = await signIn(context, baseURL!, "E2E Export");
  await page.goto("/app/settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^prepora-data-\d{4}-\d{2}-\d{2}\.json$/);
  const body = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
  expect(body.format).toBe("prepora-export-v1");
  expect(body.account.email).toBe(u.email);
});

test("Delete my account: DELETE must be typed, then the account is gone", async ({ page, context, baseURL }) => {
  let up = false;
  try {
    up = (await fetch(`${url}/functions/v1/health`, { signal: AbortSignal.timeout(5_000) })).ok;
  } catch {
    up = false;
  }
  if (!up && process.env.CI) throw new Error("Edge Functions are not running");
  test.skip(!up, "Edge Functions not running: start them with `supabase functions serve`");

  const u = await signIn(context, baseURL!, "E2E Delete Me");
  await page.goto("/app/settings");
  await page.getByTestId("delete-account").click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Delete for good" });
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("delete-confirm").fill("delete");
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("delete-confirm").fill("DELETE");
  await confirm.click();
  await expect(page).toHaveURL(/\/\?account=deleted$/, { timeout: 20_000 });
  expect((await adminClient().auth.admin.getUserById(u.id)).data.user).toBeNull();
  users = users.filter((x) => x !== u);
});

test("an admin is told to ask another admin", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, "E2E Settings Admin", "admin");
  await page.goto("/app/settings");
  await expect(page.getByText("Admin accounts can't be deleted here.")).toBeVisible();
  await expect(page.getByTestId("delete-account")).toHaveCount(0);
});
