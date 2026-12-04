import { expect, test } from "@playwright/test";
import { MyReferral } from "@prepora/shared/api/referral";
import { adminClient, createTestUser, deleteTestUser, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11.5-B1/F1: a student's referral link, a friend who signs up with it, and the credits for both
// after the friend's first scored practice (once). The Google sign-in itself can't be automated: the
// callback's claim is the same claim_referral() call made here as the friend. The rules in detail:
// supabase/tests/database/m11_5_referrals.test.sql.

let users: TestUser[] = [];
test.afterEach(async () => {
  for (const u of users) await deleteTestUser(u).catch(() => {});
  users = [];
});

const referralCredits = async (userId: string) => {
  const { data } = await adminClient().from("credit_buckets").select("granted").eq("user_id", userId).eq("source", "referral");
  return (data ?? []).reduce((s, b) => s + b.granted, 0);
};

test("Invite friends: the link, a friend joins, both get credits once after the friend's first practice", async ({ page, context, baseURL }) => {
  const referrer = await createTestUser("E2E Referrer", "user", ONBOARDED);
  users.push(referrer);
  await context.addCookies(referrer.cookies.map((c) => ({ ...c, url: baseURL! })));

  await page.goto("/app");
  await page.getByRole("button", { name: /account menu/i }).click();
  await page.getByRole("menuitem", { name: "Invite friends" }).click();
  await expect(page).toHaveURL(/\/app\/invite$/);
  const link = (await page.getByTestId("referral-link").textContent())!;
  expect(link).toMatch(/\/r\/[A-HJ-NP-Z2-9]{8}$/);
  const code = link.split("/r/")[1]!;
  await expect(page.getByRole("link", { name: "Share on WhatsApp" })).toHaveAttribute("href", new RegExp(`wa\.me/.*${code}`));

  // The friend, a brand-new account, signs up with it.
  const friend = await createTestUser("E2E Friend", "user", ONBOARDED);
  users.push(friend);
  const claim = await friend.client.rpc("claim_referral", { p_code: code });
  expect(claim.data).toEqual({ status: "pending" });
  expect(await referralCredits(friend.id)).toBe(0);

  // Their first scored practice: credits for both.
  const db = adminClient();
  await db.from("test_attempts").insert({ user_id: friend.id, module: "reading", test_id: crypto.randomUUID(), raw_score: 30, band: 7 });
  const { data: rules } = await db.from("referral_program").select("referrer_credits, invitee_credits").single();
  await expect.poll(() => referralCredits(referrer.id)).toBe(rules!.referrer_credits);
  expect(await referralCredits(friend.id)).toBe(rules!.invitee_credits);

  // A second practice: nothing more.
  await db.from("test_attempts").insert({ user_id: friend.id, module: "reading", test_id: crypto.randomUUID(), raw_score: 31, band: 7 });
  expect(await referralCredits(referrer.id)).toBe(rules!.referrer_credits);

  const { data: mine } = await referrer.client.rpc("get_my_referral");
  expect(MyReferral.parse(mine)).toMatchObject({ joined: 1, rewarded: 1, credits_earned: rules!.referrer_credits });
  await page.reload();
  await expect(page.getByTestId("referral-stats")).toContainText(String(rules!.referrer_credits));
});

test("the referral link keeps the code and opens sign-up with the invite note", async ({ page, context }) => {
  // Sign-up is behind the country gate (M2-F1): a visitor from a launched country (India).
  await page.setExtraHTTPHeaders({ "CF-IPCountry": "IN" });
  await page.goto("/r/abcd2345");
  await expect(page).toHaveURL(/\/signup\?invited=1$/);
  await expect(page.getByText("A friend invited you.")).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "prepora_ref");
  expect(cookie?.value).toBe("ABCD2345");
  expect(cookie?.httpOnly).toBe(true);

  await page.goto("/r/not-a-code");
  await expect(page).toHaveURL(/\/$/);
});

test("from a country that isn't open yet, the link still keeps the code; the gate shows the waitlist", async ({ page, context }) => {
  await page.setExtraHTTPHeaders({ "CF-IPCountry": "VN" });
  await page.goto("/r/abcd2345");
  await expect(page).toHaveURL(/\/waitlist$/);
  expect((await context.cookies()).find((c) => c.name === "prepora_ref")?.value).toBe("ABCD2345");
});
