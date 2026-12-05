import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, localSupabase, type TestUser } from "./support/local-supabase";

// M10-I1 through the real API (grade-test, score-writing, examiner-live on the local edge runtime):
//   * Gold: 2 new Reading tests today, the 3rd is refused (429 daily_tests_reached, nothing saved);
//     a test done before is still open; Platinum: 4, the 5th refused.
//   * The count is on the student's own date (a UTC+14 time zone) and starts again the next day.
//   * Writing (ai-stub scoring): Gold's 3rd new Task 2 today is refused BEFORE any credit is spent.
//   * Free and Gold can't start the voice examiner (403 feature_not_in_plan).
// The band tables themselves: tests/official-bands.test.ts (every score, both code copies).

const { url, publishableKey } = localSupabase();
const stubAi = process.env.E2E_AI === "1";
const stamp = Date.now();
const readingTests: string[] = [];
const writingTasks: string[] = [];
let users: TestUser[] = [];

async function call(fn: string, user: TestUser, body: unknown) {
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json", authorization: `Bearer ${user.accessToken}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as { error?: { code: string; details?: Record<string, unknown> } } & Record<string, unknown> };
}

const read = (user: TestUser, testId: string) => call("grade-test", user, { module: "reading", test_id: testId, answers: { "1": "true" } });

async function student(name: string, plan: "free" | "gold" | "platinum", timezone = "UTC") {
  const u = await createTestUser(name, "user", { test_type: "academic", target_band: 7, timezone });
  users.push(u);
  if (plan !== "free") await adminClient().from("profiles").update({ plan }).eq("id", u.id);
  return u;
}

async function balance(user: TestUser): Promise<number> {
  const { data } = await adminClient().from("credit_buckets").select("remaining").eq("user_id", user.id);
  return (data ?? []).reduce((s, b) => s + b.remaining, 0);
}

test.describe("M10-I1 daily full tests (API)", () => {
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

    const db = adminClient();
    for (let i = 0; i < 6; i++) {
      const { data: t, error } = await db.from("reading_tests").insert({ test_type: "academic", title: `E2E daily ${stamp} ${i}` }).select("id").single();
      if (error) throw error;
      const { data: p } = await db.from("reading_passages").insert([1, 2, 3].map((n) => ({ test_id: t.id, order_no: n, title: `P${n}`, body: "B" }))).select("id, order_no");
      await db.from("reading_questions").insert({ test_id: t.id, passage_id: p!.find((x) => x.order_no === 1)!.id, q_no: 1, q_type: "tfng", prompt: "Q", answer: { value: "true" } });
      await db.from("reading_tests").update({ status: "published" }).eq("id", t.id);
      readingTests.push(t.id);
    }
    const { data: tasks, error } = await db
      .from("writing_tasks")
      .insert([1, 2, 3].map((i) => ({ task_no: 2, title: `E2E daily essay ${stamp} ${i}`, prompt: "Some people think a daily limit helps learning. Discuss.", status: "published" })), { defaultToNull: false })
      .select("id");
    if (error) throw error;
    writingTasks.push(...tasks.map((t) => t.id));
  });

  test.afterEach(async () => {
    const db = adminClient();
    for (const u of users) {
      await db.from("test_attempts").delete().eq("user_id", u.id);
      await db.from("writing_submissions").delete().eq("user_id", u.id);
      await db.from("daily_test_usage").delete().eq("user_id", u.id);
    }
    await Promise.all(users.map((u) => deleteTestUser(u)));
    users = [];
  });

  test.afterAll(async () => {
    const db = adminClient();
    if (readingTests.length) {
      await db.from("reading_tests").update({ status: "archived" }).in("id", readingTests);
      await db.from("reading_tests").delete().in("id", readingTests);
    }
    if (writingTasks.length) {
      await db.from("writing_tasks").update({ status: "archived" }).in("id", writingTasks);
      await db.from("writing_tasks").delete().in("id", writingTasks);
    }
    // fullyParallel: this worker may run another test of this group later, which seeds again in
    // beforeAll. Start from empty lists, so it never picks the tests and tasks archived just now.
    readingTests.length = 0;
    writingTasks.length = 0;
  });

  test("Gold: 2 new Reading tests a day, the 3rd refused; a repeat is still open", async () => {
    const gold = await student("E2E Daily Gold", "gold");
    const [a, b, c] = readingTests;
    expect((await read(gold, a!)).body).toMatchObject({ allowance: null, daily_tests: { module: "reading", used: 1, limit: 2 } });
    expect((await read(gold, b!)).status).toBe(200);
    const third = await read(gold, c!);
    expect([third.status, third.body.error?.code]).toEqual([429, "daily_tests_reached"]);
    expect(third.body.error?.details).toMatchObject({ module: "reading", used: 2, limit: 2 });
    expect((await adminClient().from("test_attempts").select("id").eq("user_id", gold.id)).data).toHaveLength(2);
    expect((await read(gold, a!)).status).toBe(200); // done before: not new
  });

  test("Platinum: 4 new tests, the 5th refused", async () => {
    const plat = await student("E2E Daily Platinum", "platinum");
    for (const id of readingTests.slice(0, 4)) expect((await read(plat, id)).status).toBe(200);
    const fifth = await read(plat, readingTests[4]!);
    expect([fifth.status, fifth.body.error?.code]).toEqual([429, "daily_tests_reached"]);
  });

  test("the count is on the student's date and starts again the next day", async () => {
    const tz = "Pacific/Kiritimati"; // UTC+14: often a different date from UTC
    const gold = await student("E2E Daily Kiritimati", "gold", tz);
    await read(gold, readingTests[0]!);
    await read(gold, readingTests[1]!);
    expect((await read(gold, readingTests[2]!)).status).toBe(429);
    const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    const { data: rows } = await adminClient().from("daily_test_usage").select("day, used").eq("user_id", gold.id);
    expect(rows).toEqual([{ day: local, used: 2 }]);
    // The next local day: yesterday's count no longer applies.
    await adminClient().from("daily_test_usage").update({ day: new Date(Date.parse(local) - 86_400_000).toISOString().slice(0, 10) }).eq("user_id", gold.id);
    expect((await read(gold, readingTests[2]!)).status).toBe(200);
  });

  test("Writing: Gold's 3rd new Task 2 today is refused before any credit is spent", async () => {
    test.skip(!stubAi, "needs the ai-stub (E2E_AI=1) to score");
    const gold = await student("E2E Daily Writer", "gold");
    const essay = "Some people believe a daily limit helps. ".repeat(30);
    for (const id of writingTasks.slice(0, 2)) {
      const r = await call("score-writing", gold, { task_id: id, text: essay, input_mode: "typed" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const before = await balance(gold);
    const third = await call("score-writing", gold, { task_id: writingTasks[2], text: essay, input_mode: "typed" });
    expect([third.status, third.body.error?.code]).toEqual([429, "daily_tests_reached"]);
    expect(await balance(gold)).toBe(before);
  });

  test("Platinum: the voice examiner holds 16 credits and keeps them by time on stop", async () => {
    test.skip(!stubAi, "needs the ai-stub (E2E_AI=1) for the Gemini token");
    const plat = await student("E2E Voice Platinum", "platinum");
    const db = adminClient();
    const topicIds: string[] = [];
    const one = async (row: Record<string, unknown>) => {
      const { data, error } = await db.from("speaking_topics").insert(row as never).select("id").single();
      if (error) throw error;
      topicIds.push(data.id);
      return data.id as string;
    };
    await one({ part: 1, title: `E2E voice hometown ${stamp}`, questions: ["Where is your hometown?"], status: "published" });
    const card = await one({ part: 2, title: `E2E voice a teacher ${stamp}`, cue_card_points: ["who", "what they taught", "why you remember them"], status: "published" });
    await one({ part: 3, title: `E2E voice education ${stamp}`, parent_topic_id: card, questions: ["What makes a good teacher?"], status: "published" });
    const id = crypto.randomUUID();
    await adminClient().from("speaking_sessions").insert({ id, user_id: plat.id, mode: "full_test" });
    const before = await balance(plat);
    const start = await call("examiner-live", plat, { action: "start", session_id: id });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    expect(start.body.credits).toBe(16);
    expect(await balance(plat)).toBe(before - 16);

    const ids = { session_id: id, reservation_id: start.body.reservation_id };
    // Under 3 minutes: 2 + 2 × 1 block = 4 credits kept, 12 back.
    const stop = await call("examiner-live", plat, { action: "stop", ...ids, reason: "student_ended" });
    expect(stop.status, JSON.stringify(stop.body)).toBe(200);
    expect(stop.body).toMatchObject({ refunded: false, credits_charged: 4, credits_refunded: 12 });
    expect(await balance(plat)).toBe(before - 4);
    // Once only; then the transcript can be saved.
    expect((await call("examiner-live", plat, { action: "stop", ...ids, reason: "student_ended" })).status).toBe(409);
    const fin = await call("examiner-live", plat, { action: "finish", ...ids, events: [{ type: "ended", reason: "student_ended", at_ms: 1000 }] });
    expect(fin.body).toEqual({ saved: true });
    await db.from("speaking_sessions").delete().eq("id", id);
    await db.from("speaking_topics").update({ status: "archived" }).in("id", topicIds);
    for (const t of [...topicIds].reverse()) await db.from("speaking_topics").delete().eq("id", t);
  });

  test("Platinum: after the monthly live minutes (120), extra minutes cost twice the credits", async () => {
    test.skip(!stubAi, "needs the ai-stub (E2E_AI=1) for the Gemini token");
    const plat = await student("E2E Voice Minutes", "platinum");
    const db = adminClient();
    const topicIds: string[] = [];
    const one = async (row: Record<string, unknown>) => {
      const { data, error } = await db.from("speaking_topics").insert(row as never).select("id").single();
      if (error) throw error;
      topicIds.push(data.id);
      return data.id as string;
    };
    await one({ part: 1, title: `E2E minutes hometown ${stamp}`, questions: ["Where is your hometown?"], status: "published" });
    const card = await one({ part: 2, title: `E2E minutes a teacher ${stamp}`, cue_card_points: ["who", "what they taught", "why you remember them"], status: "published" });
    await one({ part: 3, title: `E2E minutes education ${stamp}`, parent_topic_id: card, questions: ["What makes a good teacher?"], status: "published" });

    // Earlier live sessions this month (from the 1st, UTC): 118 minutes used.
    const now = new Date();
    const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const past = (seconds: number) => ({
      user_id: plat.id,
      mode: "full_test",
      live_started_at: new Date(month).toISOString(),
      live_ended_at: new Date(month + seconds * 1000).toISOString(),
      live_max_seconds: 1200,
    });
    const { data: used, error: uError } = await db
      .from("speaking_sessions")
      .insert([...Array(5)].map(() => past(1200)).concat(past(1080)) as never)
      .select("id");
    if (uError) throw uError;

    const newSession = async () => {
      const id = crypto.randomUUID();
      await db.from("speaking_sessions").insert({ id, user_id: plat.id, mode: "full_test" });
      return id;
    };
    // Credits for an extra session (a top-up, say): the hold is 32.
    const { error: gError } = await db.from("credit_buckets").insert({ user_id: plat.id, source: "topup", granted: 100, remaining: 100 });
    if (gError) throw gError;
    const before = await balance(plat);

    // 2 included minutes left: an extra session, 20 minutes, holding 32 credits.
    const extraId = await newSession();
    const extra = await call("examiner-live", plat, { action: "start", session_id: extraId });
    expect(extra.status, JSON.stringify(extra.body)).toBe(200);
    expect([extra.body.extra, extra.body.max_seconds, extra.body.credits]).toEqual([true, 1200, 32]);
    expect(await balance(plat)).toBe(before - 32);
    const { data: extraRow } = await db.from("speaking_sessions").select("live_extra").eq("id", extraId).single();
    expect(extraRow?.live_extra).toBe(true);
    // Stopped at once: one block at the extra rate (4 + 4) is kept.
    const extraStop = await call("examiner-live", plat, { action: "stop", session_id: extraId, reservation_id: extra.body.reservation_id, reason: "student_ended" });
    expect([extraStop.status, extraStop.body.credits_charged]).toEqual([200, 8]);
    expect(await balance(plat)).toBe(before - 8);
    // Extra sessions don't use the included minutes.
    const { data: usedNow } = await db.rpc("live_voice_seconds_used", { p_user_id: plat.id });
    expect(usedNow).toBe(7080);

    // An admin turned extra minutes off: refused before anything is charged.
    await db.from("credit_costs").update({ is_active: false }).eq("action_key", "premium_voice_extra");
    try {
      const refused = await call("examiner-live", plat, { action: "start", session_id: await newSession() });
      expect([refused.status, refused.body.error?.code]).toEqual([429, "live_minutes_used"]);
      expect(refused.body.error?.details).toMatchObject({ limit_minutes: 120, used_seconds: 7080 });
      expect(await balance(plat)).toBe(before - 8);
    } finally {
      await db.from("credit_costs").update({ is_active: true }).eq("action_key", "premium_voice_extra");
    }

    // 10 minutes left (one 18-minute session less): the session may run 10 minutes, no more.
    await db.from("speaking_sessions").update({ live_ended_at: new Date(month + 600 * 1000).toISOString() }).eq("id", used![5]!.id);
    const id = await newSession();
    const start = await call("examiner-live", plat, { action: "start", session_id: id });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    expect([start.body.extra, start.body.max_seconds]).toEqual([false, 600]);
    const lasts = Date.parse(String(start.body.expires_at)) - Date.now();
    expect(lasts).toBeGreaterThan(590_000);
    expect(lasts).toBeLessThanOrEqual(600_000);
    const stop = await call("examiner-live", plat, { action: "stop", session_id: id, reservation_id: start.body.reservation_id, reason: "student_ended" });
    expect(stop.status).toBe(200);

    await db.from("speaking_sessions").delete().eq("user_id", plat.id);
    await db.from("speaking_topics").update({ status: "archived" }).in("id", topicIds);
    for (const t of [...topicIds].reverse()) await db.from("speaking_topics").delete().eq("id", t);
  });

  test("Free and Gold can't start the voice examiner", async () => {
    for (const plan of ["free", "gold"] as const) {
      const u = await student(`E2E Voice ${plan}`, plan);
      const id = crypto.randomUUID();
      await adminClient().from("speaking_sessions").insert({ id, user_id: u.id, mode: "full_test" });
      const r = await call("examiner-live", u, { action: "start", session_id: id });
      expect([r.status, r.body.error?.code]).toEqual([403, "feature_not_in_plan"]);
      expect((await adminClient().from("speaking_sessions").select("live_reservation_id").eq("id", id).single()).data?.live_reservation_id).toBeNull();
      await adminClient().from("speaking_sessions").delete().eq("id", id);
    }
  });
});
