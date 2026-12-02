import { expect, test } from "@playwright/test";
import { ExportMyData } from "@prepora/shared/api/account";
import { adminClient, createTestUser, deleteTestUser, localSupabase, ONBOARDED, type TestUser } from "./support/local-supabase";

// M11-B1 through the real API (delete-account on the local edge runtime, export_my_data):
//   * the export holds the student's own data, as the shared contract describes;
//   * delete-account needs the typed confirmation, refuses admins, and then removes the account,
//     its recordings and photos, and keeps the payment record without the user.
// What the database removes and keeps in detail: supabase/tests/database/m11_account_deletion.test.sql.

const { url, publishableKey } = localSupabase();
let users: TestUser[] = [];
// Kept on purpose when an account is deleted (anonymised), so removed here.
const keptPlans: string[] = [];

async function call(user: TestUser, body: unknown) {
  const res = await fetch(`${url}/functions/v1/delete-account`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json", authorization: `Bearer ${user.accessToken}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as { error?: { code: string } } & Record<string, unknown> };
}

test.describe("M11-B1 account deletion and export (API)", () => {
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
    if (keptPlans.length) await adminClient().from("subscriptions").delete().in("id", keptPlans);
  });

  test("export, then delete: files and data go, the payment record stays anonymised", async () => {
    const db = adminClient();
    const u = await createTestUser("E2E Leaver", "user", ONBOARDED);
    users.push(u);

    await db.from("test_attempts").insert({ user_id: u.id, module: "reading", test_id: crypto.randomUUID(), raw_score: 30, band: 7 });
    const { data: sub, error: subError } = await db.from("subscriptions")
      .insert({ user_id: u.id, plan_id: "gold", kind: "subscription", provider: "manual", current_period_end: new Date(Date.now() + 864e5).toISOString() })
      .select("id").single();
    if (subError) throw subError;
    keptPlans.push(sub.id);
    // A recording and a photo in the student's own folders.
    for (const [bucket, file, type] of [["speaking-audio", "answer.webm", "audio/webm"], ["writing-photos", "page.jpg", "image/jpeg"]] as const) {
      const { error } = await db.storage.from(bucket).upload(`${u.id}/${file}`, new Blob(["x"], { type }), { contentType: type });
      if (error) throw error;
    }

    // Export: their own data, in the shape the app downloads.
    const { data: exported, error: exportError } = await u.client.rpc("export_my_data");
    if (exportError) throw exportError;
    const doc = ExportMyData.parse(exported);
    expect(doc.account.email).toBe(u.email);
    expect(doc.reading_and_listening_attempts).toHaveLength(1);
    expect(doc.files.speaking_audio).toEqual([`${u.id}/answer.webm`]);
    expect(doc.files.writing_photos).toEqual([`${u.id}/page.jpg`]);

    // The confirmation must be typed exactly.
    expect((await call(u, { confirm: "delete" })).status).toBe(400);
    expect((await call(u, {})).status).toBe(400);

    const done = await call(u, { confirm: "DELETE" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({ deleted: true, plans_cancelled: 0, files_removed: 2 });

    const { data: gone } = await db.auth.admin.getUserById(u.id);
    expect(gone.user).toBeNull();
    expect((await db.from("profiles").select("id").eq("id", u.id)).data).toEqual([]);
    expect((await db.from("test_attempts").select("id").eq("user_id", u.id)).data).toEqual([]);
    for (const bucket of ["speaking-audio", "writing-photos"]) {
      expect((await db.storage.from(bucket).list(u.id)).data).toEqual([]);
    }
    const { data: kept } = await db.from("subscriptions").select("user_id, status").eq("id", sub.id).single();
    expect(kept).toEqual({ user_id: null, status: "cancelled" });
    users = users.filter((x) => x !== u);
  });

  test("an admin can't delete their own account here", async () => {
    const a = await createTestUser("E2E Admin Leaver", "admin", ONBOARDED);
    users.push(a);
    const res = await call(a, { confirm: "DELETE" });
    expect(res.status).toBe(403);
    expect((await adminClient().auth.admin.getUserById(a.id)).data.user).not.toBeNull();
  });
});
