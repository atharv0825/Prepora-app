import { expect, test } from "@playwright/test";
import { MockSets, StartMockSetResult } from "@prepora/shared/api/mock-test";
import { adminClient, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";
import { type MockParts, mockParts } from "./support/mock-content";

// Mock tests built by staff (migrations 20270113090000_mock_test_sets.sql and
// 20270114090000_mock_only_content.sql), through the database API as the admin panel and the
// student's page use it:
//   * mock-only content: numbered apart (Mock Test N), Gold, can't become practice content
//   * a mock test takes only mock content of the right kind, each piece in one mock test; no Speaking
//   * publishing and queueing need all four parts published; the queue publishes on its Sunday
//   * Gold opens the Gold ones only, Platinum all, Free none; one in progress; once each
//   * once a student has started one, its parts can't change
//   * only the set's own content counts, and it finishes with Writing (overall: L, R, W)

const stamp = Date.now();
const users: TestUser[] = [];
const sets: string[] = [];
const cleanups: (() => Promise<void>)[] = [];
let a: MockParts, b: MockParts, c: MockParts;
let practiceListening: string;

async function student(name: string, plan: "free" | "gold" | "platinum") {
  const u = await createTestUser(name, "user", { test_type: "academic", target_band: 7 });
  users.push(u);
  if (plan !== "free") await adminClient().from("profiles").update({ plan }).eq("id", u.id);
  return u;
}

test.describe("Mock tests built in the admin panel (API)", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "API test: run once");

  test.beforeAll(async () => {
    for (const label of ["a", "b", "c"]) {
      const made = await mockParts(`api ${label} ${stamp}`);
      cleanups.push(made.cleanup);
      if (label === "a") a = made.parts;
      else if (label === "b") b = made.parts;
      else c = made.parts;
    }
    const { data, error } = await adminClient().from("listening_tests").insert({ title: `E2E practice ${stamp}` }).select("id").single();
    if (error) throw error;
    practiceListening = data.id;
  });

  test.afterAll(async () => {
    const db = adminClient();
    for (const u of users) {
      await db.from("mock_tests").delete().eq("user_id", u.id);
      await db.from("test_attempts").delete().eq("user_id", u.id);
      await db.from("writing_submissions").delete().eq("user_id", u.id);
    }
    await Promise.all(users.map((u) => deleteTestUser(u)));
    if (sets.length) await db.from("mock_test_sets").delete().in("id", sets);
    for (const cleanup of cleanups) await cleanup();
    await db.from("listening_tests").delete().eq("id", practiceListening);
  });

  test("mock-only content: numbered apart, Gold, never practice", async () => {
    const db = adminClient();
    const { data: made, error } = await db.from("listening_tests").insert({ title: "", for_mock: true }).select("id, title, min_plan, for_mock").single();
    expect(error).toBeNull();
    try {
      expect(made!.title).toMatch(/^Mock Test \d+$/);
      expect(made!.min_plan).toBe("gold");
      const swap = await db.from("listening_tests").update({ for_mock: false }).eq("id", made!.id);
      expect(swap.error?.message).toContain("can't be swapped");
      const { data: reading } = await db.from("reading_tests").insert({ title: "", test_type: "academic", for_mock: true }).select("id, title").single();
      expect(reading!.title).toMatch(/^Academic Mock Test \d+$/);
      await db.from("reading_tests").delete().eq("id", reading!.id);
    } finally {
      await db.from("listening_tests").delete().eq("id", made!.id);
    }
  });

  test("staff build, publish and queue rules, plans, once each, parts locked, own content, ends with Writing", async () => {
    const editor = await createTestUser("Mock editor", "content_editor");
    users.push(editor);

    // Staff create it; students can't.
    const pupil = await student("Mock pupil", "platinum");
    expect((await pupil.client.from("mock_test_sets").insert({ title: "Mine" })).error?.code).toBe("42501");
    const { data: gold, error } = await editor.client.from("mock_test_sets").insert({ title: `E2E Gold mock ${stamp}`, min_plan: "gold", sort_order: 1 }).select("id").single();
    expect(error).toBeNull();
    sets.push(gold!.id);

    // Practice content and the wrong kind: refused on save.
    const practice = await editor.client.from("mock_test_sets").update({ listening_test_id: practiceListening }).eq("id", gold!.id);
    expect(practice.error?.message).toContain("must be a mock Listening test");
    const wrong = await editor.client.from("mock_test_sets").update({ writing_t1_task_id: a.writing_t2_task_id }).eq("id", gold!.id);
    expect(wrong.error?.message).toContain("Writing Task 1 must be an academic mock Task 1");

    // Publishing: all four parts (no Speaking).
    await editor.client.from("mock_test_sets").update({ listening_test_id: a.listening_test_id }).eq("id", gold!.id);
    expect((await editor.client.from("mock_test_sets").update({ status: "published" }).eq("id", gold!.id)).error?.message).toContain("Choose all four parts first");
    expect((await editor.client.from("mock_test_sets").update(a).eq("id", gold!.id)).error).toBeNull();
    expect((await editor.client.from("mock_test_sets").update({ status: "published" }).eq("id", gold!.id)).error).toBeNull();

    // Each piece of mock content in one mock test only.
    const { data: plat } = await editor.client.from("mock_test_sets").insert({ title: `E2E Platinum mock ${stamp}`, min_plan: "platinum", sort_order: 2 }).select("id").single();
    sets.push(plat!.id);
    const shared = await editor.client.from("mock_test_sets").update({ reading_test_id: a.reading_test_id }).eq("id", plat!.id);
    expect(shared.error?.message).toContain(`already used in "E2E Gold mock ${stamp}"`);
    expect((await editor.client.from("mock_test_sets").update({ ...b, status: "published" }).eq("id", plat!.id)).error).toBeNull();

    // The queue: a Sunday, all parts ready; published by the job once its Sunday 06:00 IST has come.
    const { data: queued } = await editor.client.from("mock_test_sets").insert({ title: `E2E Queued mock ${stamp}`, min_plan: "gold", sort_order: 3 }).select("id").single();
    sets.push(queued!.id);
    expect((await editor.client.from("mock_test_sets").update({ publish_on: "2099-01-04" }).eq("id", queued!.id)).error?.message).toContain("Choose all four parts first");
    await editor.client.from("mock_test_sets").update(c).eq("id", queued!.id);
    expect((await editor.client.from("mock_test_sets").update({ publish_on: "2099-01-05" }).eq("id", queued!.id)).error?.code).toBe("23514"); // a Monday
    expect((await editor.client.from("mock_test_sets").update({ publish_on: "2099-01-04" }).eq("id", queued!.id)).error).toBeNull();
    // Students see when it comes out (not the draft itself): 06:00 India time = 00:30 UTC.
    expect((await pupil.client.rpc("next_mock_set_release")).data).toEqual({ publish_on: "2099-01-04", at: "2099-01-04T00:30:00+00:00", count: 1 });
    expect((await pupil.client.from("mock_test_sets").select("id").eq("id", queued!.id)).data).toEqual([]);
    const db = adminClient();
    expect((await editor.client.rpc("publish_due_mock_sets")).error?.code).toBe("42501"); // the job's, not staff's
    await db.rpc("publish_due_mock_sets").throwOnError();
    const row = async () => (await db.from("mock_test_sets").select("status, publish_on, published_at").eq("id", queued!.id).single()).data!;
    expect(await row()).toMatchObject({ status: "draft", publish_on: "2099-01-04" }); // not yet
    expect((await editor.client.from("mock_test_sets").update({ publish_on: "2026-01-04" }).eq("id", queued!.id)).error).toBeNull(); // a Sunday gone by
    await db.rpc("publish_due_mock_sets").throwOnError();
    expect(await row()).toMatchObject({ status: "published", publish_on: null });
    expect((await row()).published_at).not.toBeNull();

    // What each plan sees and can start.
    const goldStudent = await student("Mock gold", "gold");
    const freeStudent = await student("Mock free", "free");
    const mine = async (u: TestUser) => MockSets.parse((await u.client.rpc("get_my_mock_sets")).data).filter((s) => sets.includes(s.id));
    expect((await mine(goldStudent)).map((s) => [s.title, s.open])).toEqual([
      [`E2E Gold mock ${stamp}`, true],
      [`E2E Platinum mock ${stamp}`, false],
      [`E2E Queued mock ${stamp}`, true],
    ]);
    expect((await mine(pupil)).every((s) => s.open)).toBe(true);
    expect((await mine(freeStudent)).some((s) => s.open)).toBe(false);

    const start = async (u: TestUser, setId: string) => StartMockSetResult.parse((await u.client.rpc("start_mock_set", { p_set_id: setId })).data);
    expect(await start(goldStudent, plat!.id)).toEqual({ ok: false, code: "plan_required", plan: "platinum" });
    expect(await start(freeStudent, gold!.id)).toEqual({ ok: false, code: "plan_required", plan: "gold" });
    expect((await start(goldStudent, gold!.id)).ok).toBe(true);
    // One in progress at a time.
    expect(await start(goldStudent, gold!.id)).toMatchObject({ ok: false, code: "conflict" });
    expect((await mine(goldStudent))[0]!.mine).toMatchObject({ status: "in_progress" });

    // Taken: its parts can't change now.
    const locked = await editor.client.from("mock_test_sets").update({ listening_test_id: null }).eq("id", gold!.id);
    expect(locked.error?.message).toContain("its parts can't change");

    // Only the set's own content counts: another mock test's Listening attempt is ignored.
    const later = (s: number) => new Date(Date.now() + s * 1000).toISOString();
    await db.from("test_attempts").insert({ user_id: goldStudent.id, test_id: b.listening_test_id, module: "listening", mode: "exam", answers: {}, raw_score: 30, band: 7, created_at: later(1) });
    type Row = { listening_band: number | null; writing_band: number | null; overall_band: number | null; status: string; set_id: string };
    let advanced = (await goldStudent.client.rpc("advance_my_mock_test")).data as Row;
    expect(advanced.set_id).toBe(gold!.id);
    expect(advanced.listening_band).toBeNull();

    // Listening, Reading, Writing: then it's finished (no Speaking); overall = their average.
    await db.from("test_attempts").insert({ user_id: goldStudent.id, test_id: a.listening_test_id, module: "listening", mode: "exam", answers: {}, raw_score: 30, band: 7, created_at: later(2) });
    await db.from("test_attempts").insert({ user_id: goldStudent.id, test_id: a.reading_test_id, module: "reading", answers: {}, raw_score: 30, band: 6.5, created_at: later(3) });
    const essay = { user_id: goldStudent.id, input_mode: "typed" as const, text: "My answer.", word_count: 2, scores: { ta: 6, cc: 6, lr: 6, gra: 6 }, feedback: { detail: "summary", summary: "Ok.", corrections_count: 0 } };
    await db.from("writing_submissions").insert([
      { ...essay, task_id: a.writing_t1_task_id, band: 6, created_at: later(4) },
      { ...essay, task_id: a.writing_t2_task_id, band: 6, created_at: later(5) },
    ]).throwOnError();
    advanced = (await goldStudent.client.rpc("advance_my_mock_test")).data as Row;
    expect(advanced.status).toBe("completed");
    expect((await goldStudent.client.rpc("advance_my_mock_test")).data).toBeNull(); // nothing in progress any more
    const { data: done } = await db.from("mock_tests").select("status, listening_band, reading_band, writing_band, speaking_band, overall_band").eq("user_id", goldStudent.id).eq("set_id", gold!.id).single();
    expect(done).toEqual({ status: "completed", listening_band: 7, reading_band: 6.5, writing_band: 6, speaking_band: null, overall_band: 6.5 });

    // Taken: it can't be taken again (a given-up one could be restarted).
    expect(await start(goldStudent, gold!.id)).toEqual({ ok: false, code: "already_taken" });
  });
});
