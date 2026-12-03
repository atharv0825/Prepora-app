import { expect, test } from "@playwright/test";
import { createTestUser, deleteTestUser, localSupabase, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11-B2 through a real function: requests are counted per user before anything else happens, and
// over the limit the answer is 429 rate_limited with when to try again. delete-account allows 3 a
// minute; the bodies here are invalid, so nothing is ever deleted. The limits themselves:
// supabase/functions/_shared/rate_limit.ts; the counter: supabase/tests/database/m11_rate_limits.test.sql.

const { url, publishableKey } = localSupabase();
let users: TestUser[] = [];

const call = (user: TestUser) =>
  fetch(`${url}/functions/v1/delete-account`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json", authorization: `Bearer ${user.accessToken}` },
    body: JSON.stringify({ confirm: "not this" }),
  });

test.describe("M11-B2 per-user request limits (API)", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "API test: run once");

  test.beforeAll(async () => {
    let up = false;
    try {
      up = (await fetch(`${url}/functions/v1/health`, { signal: AbortSignal.timeout(5_000) })).ok;
    } catch {
      up = false;
    }
    if (!up && process.env.CI) throw new Error("Edge Functions are not running");
    test.skip(!up, "Edge Functions not running: start them with `supabase functions serve`");
  });

  test.afterAll(async () => {
    for (const u of users) await deleteTestUser(u).catch(() => {});
    users = [];
  });

  test("over the limit: 429 rate_limited, per student", async () => {
    const a = await createTestUser("E2E Limits A", "user", ONBOARDED);
    const b = await createTestUser("E2E Limits B", "user", ONBOARDED);
    users.push(a, b);

    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await call(a)).status);
    expect(statuses).toEqual([400, 400, 400]); // counted, then refused for the bad body
    const over = await call(a);
    expect(over.status).toBe(429);
    const body = (await over.json()) as { error: { code: string; message: string; details: { retry_after: number } } };
    expect(body.error.code).toBe("rate_limited");
    expect(body.error.message).toMatch(/Please wait \d+ (seconds|minutes)/);
    expect(body.error.details.retry_after).toBeGreaterThan(0);

    // Another student isn't affected.
    expect((await call(b)).status).toBe(400);
  });
});
