import { expect, test } from "@playwright/test";
import { MockSets, StartMockSetResult } from "@prepora/shared/api/mock-test";
import { adminClient, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";

// Mock tests built by staff (migration 20270113090000_mock_test_sets.sql), through the database
// API as the admin panel and the student's page use it:
//   * staff build one; publishing needs all five parts published (and the right kinds)
//   * Gold opens the Gold ones only, Platinum all, Free none; one in progress; once each
//   * once a student has started one, its parts can't change
//   * advance_my_mock_test only takes the set's own Listening test

const stamp = Date.now();
const made = { listening: [] as string[], reading: [] as string[], writing: [] as string[], speaking: [] as string[], sets: [] as string[] };
const users: TestUser[] = [];
let parts: { listening_test_id: string; reading_test_id: string; writing_t1_task_id: string; writing_t2_task_id: string; speaking_card_id: string };
let otherListening: string;

async function student(name: string, plan: "free" | "gold" | "platinum") {
  const u = await createTestUser(name, "user", { test_type: "academic", target_band: 7 });
  users.push(u);
  if (plan !== "free") await adminClient().from("profiles").update({ plan }).eq("id", u.id);
  return u;
}

async function publishedListening(label: string) {
  const db = adminClient();
  const { data: t, error } = await db.from("listening_tests").insert({ title: `E2E mock ${label} ${stamp}`, plan_override: "free" }).select("id").single();
  if (error) throw error;
  const { data: sections, error: sError } = await db
    .from("listening_sections")
    .insert([1, 2, 3, 4].map((n) => ({ test_id: t.id, order_no: n, title: `Part ${n}`, audio_url: `https://audio.test/${n}.mp3`, duration_sec: 3, transcript: `Part ${n}.` })))
    .select("id, order_no");
  if (sError) throw sError;
  const s1 = sections.find((s) => s.order_no === 1)!.id;
  const { error: qError } = await db
    .from("listening_questions")
    .insert({ test_id: t.id, section_id: s1, q_no: 1, q_type: "note_table_completion", prompt: "A swim costs £___", options: { max_words: 1, number_allowed: true }, answer: { accept: ["12"] } });
  if (qError) throw qError;
  const { error: pError } = await db.from("listening_tests").update({ status: "published" }).eq("id", t.id);
  if (pError) throw pError;
  made.listening.push(t.id);
  return t.id;
}

test.describe("Mock tests built in the admin panel (API)", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "API test: run once");

  test.beforeAll(async () => {
    const db = adminClient();
    const listening = await publishedListening("listening");
    otherListening = await publishedListening("other");

    const { data: r, error: rError } = await db.from("reading_tests").insert({ test_type: "academic", title: `E2E mock reading ${stamp}`, plan_override: "free" }).select("id").single();
    if (rError) throw rError;
    const { data: p } = await db.from("reading_passages").insert([1, 2, 3].map((n) => ({ test_id: r.id, order_no: n, title: `P${n}`, body: "B" }))).select("id, order_no");
    await db.from("reading_questions").insert({ test_id: r.id, passage_id: p!.find((x) => x.order_no === 1)!.id, q_no: 1, q_type: "tfng", prompt: "Q", answer: { value: "true" } });
    const { error: rpError } = await db.from("reading_tests").update({ status: "published" }).eq("id", r.id);
    if (rpError) throw rpError;
    made.reading.push(r.id);

    const { data: tasks, error: wError } = await db
      .from("writing_tasks")
      .insert(
        [
          { task_no: 1, test_type: "academic" as const, title: `E2E mock chart ${stamp}`, prompt: "Summarise the chart.", image_url: "https://img.test/chart.png", status: "published" as const },
          { task_no: 2, title: `E2E mock essay ${stamp}`, prompt: "Discuss both views.", status: "published" as const },
        ],
        { defaultToNull: false },
      )
      .select("id, task_no");
    if (wError) throw wError;
    made.writing.push(...tasks.map((t) => t.id));

    const { data: card, error: cError } = await db
      .from("speaking_topics")
      .insert({ part: 2, title: `E2E mock a teacher ${stamp}`, cue_card_points: ["who", "what", "why"], status: "published" } as never)
      .select("id")
      .single();
    if (cError) throw cError;
    made.speaking.push(card.id);

    parts = {
      listening_test_id: listening,
      reading_test_id: r.id,
      writing_t1_task_id: tasks.find((t) => t.task_no === 1)!.id,
      writing_t2_task_id: tasks.find((t) => t.task_no === 2)!.id,
      speaking_card_id: card.id,
    };
  });

  test.afterAll(async () => {
    const db = adminClient();
    for (const u of users) {
      await db.from("mock_tests").delete().eq("user_id", u.id);
      await db.from("test_attempts").delete().eq("user_id", u.id);
    }
    await Promise.all(users.map((u) => deleteTestUser(u)));
    if (made.sets.length) await db.from("mock_test_sets").delete().in("id", made.sets);
    if (made.speaking.length) await db.from("speaking_topics").delete().in("parent_topic_id", made.speaking);
    if (made.speaking.length) await db.from("speaking_topics").delete().in("id", made.speaking);
    if (made.writing.length) await db.from("writing_tasks").delete().in("id", made.writing);
  });

  test("staff build, publish rules, plans, once each, parts locked, own content only", async () => {
    const editor = await createTestUser("Mock editor", "content_editor");
    users.push(editor);

    // Staff create it; students can't.
    const pupil = await student("Mock pupil", "platinum");
    expect((await pupil.client.from("mock_test_sets").insert({ title: "Mine" })).error?.code).toBe("42501");
    const { data: gold, error } = await editor.client.from("mock_test_sets").insert({ title: `E2E Gold mock ${stamp}`, min_plan: "gold", sort_order: 1 }).select("id").single();
    expect(error).toBeNull();
    made.sets.push(gold!.id);

    // Wrong kind of part: refused on save.
    const wrong = await editor.client.from("mock_test_sets").update({ writing_t1_task_id: parts.writing_t2_task_id }).eq("id", gold!.id);
    expect(wrong.error?.message).toContain("Writing Task 1 must be an academic Task 1");

    // Publishing: all five parts, each published, and the card needs a published Part 3.
    await editor.client.from("mock_test_sets").update(parts).eq("id", gold!.id);
    expect((await editor.client.from("mock_test_sets").update({ status: "published" }).eq("id", gold!.id)).error?.message).toContain("needs a published Part 3");
    const { data: discussion } = await adminClient()
      .from("speaking_topics")
      .insert({ part: 3, title: `E2E mock education ${stamp}`, parent_topic_id: parts.speaking_card_id, questions: ["What makes a good teacher?"], status: "published" } as never)
      .select("id")
      .single();
    expect(discussion).not.toBeNull();
    expect((await editor.client.from("mock_test_sets").update({ status: "published" }).eq("id", gold!.id)).error).toBeNull();

    const { data: plat } = await editor.client
      .from("mock_test_sets")
      .insert({ title: `E2E Platinum mock ${stamp}`, min_plan: "platinum", sort_order: 2, ...parts, status: "published" })
      .select("id")
      .single();
    made.sets.push(plat!.id);

    // What each plan sees and can start.
    const goldStudent = await student("Mock gold", "gold");
    const freeStudent = await student("Mock free", "free");
    const mine = async (u: TestUser) => MockSets.parse((await u.client.rpc("get_my_mock_sets")).data).filter((s) => made.sets.includes(s.id));
    expect((await mine(goldStudent)).map((s) => [s.title, s.open])).toEqual([
      [`E2E Gold mock ${stamp}`, true],
      [`E2E Platinum mock ${stamp}`, false],
    ]);
    expect((await mine(pupil)).every((s) => s.open)).toBe(true);
    expect((await mine(freeStudent)).some((s) => s.open)).toBe(false);

    const start = async (u: TestUser, setId: string) => StartMockSetResult.parse((await u.client.rpc("start_mock_set", { p_set_id: setId })).data);
    expect(await start(goldStudent, plat!.id)).toEqual({ ok: false, code: "plan_required", plan: "platinum" });
    expect(await start(freeStudent, gold!.id)).toEqual({ ok: false, code: "plan_required", plan: "gold" });
    const started = await start(goldStudent, gold!.id);
    expect(started.ok).toBe(true);
    // One in progress at a time.
    expect(await start(goldStudent, gold!.id)).toMatchObject({ ok: false, code: "conflict" });
    expect((await mine(goldStudent))[0]!.mine).toMatchObject({ status: "in_progress" });

    // Taken: its parts can't change now.
    const locked = await editor.client.from("mock_test_sets").update({ listening_test_id: otherListening }).eq("id", gold!.id);
    expect(locked.error?.message).toContain("its parts can't change");

    // Only the set's own Listening test counts: another test's attempt is ignored.
    const db = adminClient();
    await db.from("test_attempts").insert({ user_id: goldStudent.id, test_id: otherListening, module: "listening", mode: "exam", answers: {}, raw_score: 30, band: 7 });
    let advanced = (await goldStudent.client.rpc("advance_my_mock_test")).data as { listening_band: number | null; set_id: string };
    expect(advanced.set_id).toBe(gold!.id);
    expect(advanced.listening_band).toBeNull();
    await db.from("test_attempts").insert({ user_id: goldStudent.id, test_id: parts.listening_test_id, module: "listening", mode: "exam", answers: {}, raw_score: 30, band: 7 });
    advanced = (await goldStudent.client.rpc("advance_my_mock_test")).data as { listening_band: number | null; set_id: string };
    expect(advanced.listening_band).toBe(7);

    // Finished (marked done here): it can't be taken again.
    await db.from("mock_tests").update({ status: "abandoned", finished_at: null }).eq("user_id", goldStudent.id);
    const again = await start(goldStudent, gold!.id);
    expect(again.ok).toBe(true); // given up: may restart
    await db
      .from("mock_tests")
      .update({ status: "completed", listening_band: 7, reading_band: 7, writing_band: 7, speaking_band: 7, overall_band: 7, finished_at: new Date().toISOString() })
      .eq("user_id", goldStudent.id)
      .eq("status", "in_progress");
    expect(await start(goldStudent, gold!.id)).toEqual({ ok: false, code: "already_taken" });
  });
});
