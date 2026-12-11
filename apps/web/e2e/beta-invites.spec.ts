import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";

// M12-A1 (migration 20270122090000_beta_invites.sql): beta invites through the database API, as
// the admin panel's invite action calls it. Admins only; inviting sets invited_at once; Resend
// returns the row again without moving invited_at; new people get a waitlist row; each email
// outcome is recorded with an audit entry; the counts follow. The email itself is sent by the
// admin Worker (Cloudflare Email Sending), not tested here.

test.describe("beta invites (API)", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "API test: run once");

  const tag = `e2e-invite-${Date.now()}`;
  const listed = `${tag}-listed@example.com`;
  const fresh = `${tag}-new@example.com`;
  let admin: TestUser;
  let student: TestUser;
  let listedId: number;

  test.beforeAll(async () => {
    [admin, student] = await Promise.all([createTestUser("Invite Admin", "admin"), createTestUser("Invite Student")]);
    const { data } = await adminClient().from("waitlist").insert({ email: listed, country_code: "IN", source: "hero" }).select("id").single().throwOnError();
    listedId = data!.id;
  });

  test.afterAll(async () => {
    const db = adminClient();
    await db.from("waitlist").delete().in("email", [listed, fresh]);
    await Promise.all([deleteTestUser(admin), deleteTestUser(student)]);
  });

  test("an admin invites, records the email and resends; a student can't", async () => {
    const denied = await student.client.rpc("admin_invite_waitlist", { p_ids: [listedId] });
    expect(denied.error?.code).toBe("42501");

    const bad = await admin.client.rpc("admin_invite_waitlist", { p_emails: ["not-an-email"] });
    expect(bad.error?.code).toBe("22023");

    const first = await admin.client.rpc("admin_invite_waitlist", { p_ids: [listedId], p_emails: [fresh.toUpperCase()] });
    expect(first.error).toBeNull();
    expect(first.data!.map((r) => [r.email, r.newly_invited]).sort()).toEqual([
      [listed, true], // sorted: "…-listed@" before "…-new@"
      [fresh, true],
    ]);

    const db = adminClient();
    const { data: before } = await db.from("waitlist").select("email, source, invited_at, invited_by").in("email", [listed, fresh]).throwOnError();
    for (const row of before!) {
      expect(row.invited_at).not.toBeNull();
      expect(row.invited_by).toBe(admin.id);
    }
    expect(before!.find((r) => r.email === fresh)!.source).toBe("invite");

    // Inviting again without Resend does nothing; with Resend the row comes back, invited_at stays.
    const again = await admin.client.rpc("admin_invite_waitlist", { p_ids: [listedId] });
    expect(again.data).toEqual([]);
    const resend = await admin.client.rpc("admin_invite_waitlist", { p_ids: [listedId], p_resend: true });
    expect(resend.data).toEqual([{ id: listedId, email: listed, newly_invited: false }]);
    const { data: after } = await db.from("waitlist").select("invited_at").eq("id", listedId).single().throwOnError();
    expect(after!.invited_at).toBe(before!.find((r) => r.email === listed)!.invited_at);

    // The email outcomes: one failed, then sent.
    expect((await admin.client.rpc("admin_record_invite_email", { p_id: listedId, p_newly: true, p_error: "E_DELIVERY_FAILED: test" })).error).toBeNull();
    let row = (await db.from("waitlist").select("invite_emailed_at, invite_email_error, invite_emails").eq("id", listedId).single().throwOnError()).data!;
    expect(row).toMatchObject({ invite_emailed_at: null, invite_email_error: "E_DELIVERY_FAILED: test", invite_emails: 0 });
    expect((await admin.client.rpc("admin_record_invite_email", { p_id: listedId, p_newly: false })).error).toBeNull();
    row = (await db.from("waitlist").select("invite_emailed_at, invite_email_error, invite_emails").eq("id", listedId).single().throwOnError()).data!;
    expect(row.invite_email_error).toBeNull();
    expect(row.invite_emailed_at).not.toBeNull();
    expect(row.invite_emails).toBe(1);
    expect((await student.client.rpc("admin_record_invite_email", { p_id: listedId, p_newly: false })).error?.code).toBe("42501");

    const { data: audit } = await admin.client.rpc("admin_audit_entries", { p_entities: ["waitlist"], p_entity_id: String(listedId) });
    expect(audit!.map((a) => a.action).sort()).toEqual(["waitlist.invite", "waitlist.resend_invite"]);

    const stats = await admin.client.rpc("admin_invite_stats");
    expect(stats.error).toBeNull();
    expect((stats.data as { invited: number }).invited).toBeGreaterThanOrEqual(2);
    expect((await student.client.rpc("admin_invite_stats")).error?.code).toBe("42501");
  });
});
