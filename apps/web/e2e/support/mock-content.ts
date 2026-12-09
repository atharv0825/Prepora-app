import { adminClient } from "./local-supabase";

// A published, admin-built mock test (mock_test_sets) with its own published content: a Listening
// test (4 sections, 1 question), an Academic Reading test, Writing Task 1 and 2, a Part 2 cue card
// and its Part 3. For the browser tests of the student's mock page.

export type MockContent = {
  setId: string;
  title: string;
  listeningTestId: string;
  readingTestId: string;
  cardId: string;
  cleanup: () => Promise<void>;
};

export async function publishedMockSet(label: string, minPlan: "gold" | "platinum", sortOrder = 1): Promise<MockContent> {
  const db = adminClient();
  const tag = `${label} ${Date.now()}`;

  const { data: l, error: lError } = await db.from("listening_tests").insert({ title: `E2E mock ${tag}`, plan_override: "free" }).select("id").single();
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

  const { data: r, error: rError } = await db.from("reading_tests").insert({ test_type: "academic", title: `E2E mock ${tag}`, plan_override: "free" }).select("id").single();
  if (rError) throw rError;
  const { data: p } = await db.from("reading_passages").insert([1, 2, 3].map((n) => ({ test_id: r.id, order_no: n, title: `P${n}`, body: "B" }))).select("id, order_no");
  await db.from("reading_questions").insert({ test_id: r.id, passage_id: p!.find((x) => x.order_no === 1)!.id, q_no: 1, q_type: "tfng", prompt: "Q", answer: { value: "true" } });
  await db.from("reading_tests").update({ status: "published" }).eq("id", r.id).throwOnError();

  const { data: tasks, error: wError } = await db
    .from("writing_tasks")
    .insert(
      [
        { task_no: 1, test_type: "academic" as const, title: `E2E mock chart ${tag}`, prompt: "Summarise the chart.", image_url: "https://img.test/chart.png", status: "published" as const },
        { task_no: 2, title: `E2E mock essay ${tag}`, prompt: "Discuss both views.", status: "published" as const },
      ],
      { defaultToNull: false },
    )
    .select("id, task_no");
  if (wError) throw wError;

  const { data: card, error: cError } = await db
    .from("speaking_topics")
    .insert({ part: 2, title: `E2E mock a teacher ${tag}`, cue_card_points: ["who", "what", "why"], status: "published" } as never)
    .select("id")
    .single();
  if (cError) throw cError;
  const cardId = (card as { id: string }).id;
  const { data: discussion, error: dError } = await db
    .from("speaking_topics")
    .insert({ part: 3, title: `E2E mock education ${tag}`, parent_topic_id: cardId, questions: ["What makes a good teacher?"], status: "published" } as never)
    .select("id")
    .single();
  if (dError) throw dError;

  const title = `E2E ${minPlan} mock ${tag}`;
  const { data: set, error } = await db
    .from("mock_test_sets")
    .insert({
      title,
      min_plan: minPlan,
      sort_order: sortOrder,
      listening_test_id: l.id,
      reading_test_id: r.id,
      writing_t1_task_id: tasks.find((t) => t.task_no === 1)!.id,
      writing_t2_task_id: tasks.find((t) => t.task_no === 2)!.id,
      speaking_card_id: cardId,
      status: "published",
    })
    .select("id")
    .single();
  if (error) throw error;

  return {
    setId: set.id,
    title,
    listeningTestId: l.id,
    readingTestId: r.id,
    cardId,
    cleanup: async () => {
      await db.from("mock_tests").delete().eq("set_id", set.id);
      await db.from("mock_test_sets").delete().eq("id", set.id);
      await db.from("speaking_topics").delete().eq("id", (discussion as { id: string }).id);
      await db.from("speaking_topics").delete().eq("id", cardId);
      await db.from("writing_tasks").delete().in("id", tasks.map((t) => t.id));
      await db.from("reading_tests").delete().eq("id", r.id);
      await db.from("listening_tests").delete().eq("id", l.id);
    },
  };
}
