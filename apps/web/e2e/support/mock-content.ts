import { adminClient } from "./local-supabase";

// Content made for mock tests (for_mock; migration 20270114090000_mock_only_content.sql), and a
// published, admin-built mock test (mock_test_sets) with it: a Listening test (4 sections, 1
// question), an Academic Reading test, Writing Task 1 and 2. No Speaking. For the browser and API
// tests of mock tests.

export type MockParts = {
  listening_test_id: string;
  reading_test_id: string;
  writing_t1_task_id: string;
  writing_t2_task_id: string;
};

/** Published mock-only content for one mock test, and how to remove it. */
export async function mockParts(tag: string): Promise<{ parts: MockParts; cleanup: () => Promise<void> }> {
  const db = adminClient();

  const { data: l, error: lError } = await db.from("listening_tests").insert({ title: `E2E mock ${tag}`, for_mock: true }).select("id").single();
  if (lError) throw lError;
  const { data: sections, error: sError } = await db
    .from("listening_sections")
    .insert([1, 2, 3, 4].map((n) => ({ test_id: l.id, order_no: n, title: `Part ${n}`, audio_url: `https://audio.test/${n}.mp3`, duration_sec: 3, transcript: `Part ${n}.` })))
    .select("id, order_no");
  if (sError) throw sError;
  const { error: qError } = await db.from("listening_questions").insert({
    test_id: l.id,
    section_id: sections.find((s) => s.order_no === 1)!.id,
    q_no: 1,
    q_type: "note_table_completion",
    prompt: "A swim costs £___",
    options: { max_words: 1, number_allowed: true },
    answer: { accept: ["12"] },
  });
  if (qError) throw qError;
  await db.from("listening_tests").update({ status: "published" }).eq("id", l.id).throwOnError();

  const { data: r, error: rError } = await db.from("reading_tests").insert({ test_type: "academic", title: `E2E mock ${tag}`, for_mock: true }).select("id").single();
  if (rError) throw rError;
  const { data: p } = await db.from("reading_passages").insert([1, 2, 3].map((n) => ({ test_id: r.id, order_no: n, title: `P${n}`, body: "B" }))).select("id, order_no");
  await db.from("reading_questions").insert({ test_id: r.id, passage_id: p!.find((x) => x.order_no === 1)!.id, q_no: 1, q_type: "tfng", prompt: "Q", answer: { value: "true" } });
  await db.from("reading_tests").update({ status: "published" }).eq("id", r.id).throwOnError();

  const { data: tasks, error: wError } = await db
    .from("writing_tasks")
    .insert(
      [
        { task_no: 1, test_type: "academic" as const, title: `E2E mock chart ${tag}`, prompt: "Summarise the chart.", image_url: "https://img.test/chart.png", status: "published" as const, for_mock: true },
        { task_no: 2, title: `E2E mock essay ${tag}`, prompt: "Discuss both views.", status: "published" as const, for_mock: true },
      ],
      { defaultToNull: false },
    )
    .select("id, task_no");
  if (wError) throw wError;

  return {
    parts: {
      listening_test_id: l.id,
      reading_test_id: r.id,
      writing_t1_task_id: tasks.find((t) => t.task_no === 1)!.id,
      writing_t2_task_id: tasks.find((t) => t.task_no === 2)!.id,
    },
    cleanup: async () => {
      await db.from("writing_tasks").delete().in("id", tasks.map((t) => t.id));
      await db.from("reading_tests").delete().eq("id", r.id);
      await db.from("listening_tests").delete().eq("id", l.id);
    },
  };
}

export type MockContent = {
  setId: string;
  title: string;
  listeningTestId: string;
  readingTestId: string;
  cleanup: () => Promise<void>;
};

export async function publishedMockSet(label: string, minPlan: "gold" | "platinum", sortOrder = 1): Promise<MockContent> {
  const db = adminClient();
  const tag = `${label} ${Date.now()}`;
  const content = await mockParts(tag);

  const title = `E2E ${minPlan} mock ${tag}`;
  const { data: set, error } = await db
    .from("mock_test_sets")
    .insert({ title, min_plan: minPlan, sort_order: sortOrder, ...content.parts, status: "published" })
    .select("id")
    .single();
  if (error) throw error;

  return {
    setId: set.id,
    title,
    listeningTestId: content.parts.listening_test_id,
    readingTestId: content.parts.reading_test_id,
    cleanup: async () => {
      await db.from("mock_tests").delete().eq("set_id", set.id);
      await db.from("mock_test_sets").delete().eq("id", set.id);
      await content.cleanup();
    },
  };
}
