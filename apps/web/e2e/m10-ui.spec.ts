import { expect, test, type BrowserContext, type WebSocketRoute } from "@playwright/test";
import { ONBOARDED, adminClient, createTestUser, deleteTestUser, type TestUser } from "./support/local-supabase";
import { publishedMockSet } from "./support/mock-content";

// M10-F1..F4 in the browser.
//   F1  the "new tests left today" note and the limit message (Gold is told about Platinum)
//   F3  the mock test: the admin-built ones by plan, start, a finished section is picked up, the banner, giving up
//   F4  pricing wording
//   F2  the voice examiner: Gold sees the upgrade; Platinum (with E2E_AI=1: the ai-stub gives a
//       fake Gemini token and scores) runs a full test against a scripted Gemini Live socket
//       (page.routeWebSocket), then lands on the scored session.

const stubAi = process.env.E2E_AI === "1";
const stamp = Math.random().toString(36).slice(2, 8);
let users: TestUser[] = [];
const topicIds: string[] = [];

test.use({ permissions: ["microphone"] });
test.skip(({ isMobile }) => isMobile, "the desktop project covers these flows");

test.afterEach(async () => {
  const db = adminClient();
  for (const u of users) {
    const { data } = await db.storage.from("speaking-audio").list(u.id);
    if (data?.length) await db.storage.from("speaking-audio").remove(data.map((f) => `${u.id}/${f.name}`));
    await db.from("mock_tests").delete().eq("user_id", u.id);
    await db.from("speaking_sessions").delete().eq("user_id", u.id);
    await db.from("test_attempts").delete().eq("user_id", u.id);
    await db.from("daily_test_usage").delete().eq("user_id", u.id);
  }
  await Promise.all(users.map((u) => deleteTestUser(u)));
  users = [];
});

test.afterAll(async () => {
  const db = adminClient();
  if (!topicIds.length) return;
  await db.from("speaking_responses").delete().in("topic_id", topicIds);
  await db.from("speaking_topics").update({ status: "archived" }).in("id", topicIds);
  for (const id of [...topicIds].reverse()) await db.from("speaking_topics").delete().eq("id", id);
});

async function student(context: BrowserContext, baseURL: string, name: string, plan: "free" | "gold" | "platinum") {
  const u = await createTestUser(name, "user", { ...ONBOARDED, timezone: "UTC" });
  users.push(u);
  if (plan !== "free") await adminClient().from("profiles").update({ plan }).eq("id", u.id);
  await context.addCookies(u.cookies.map((c) => ({ ...c, url: baseURL })));
  return u;
}

const today = () => new Date().toISOString().slice(0, 10);

test("F1: Speaking tests left today, the limit message with Platinum for Gold; nothing elsewhere or on Free", async ({ page, context, baseURL }) => {
  const gold = await student(context, baseURL!, "E2E Daily Gold", "gold");
  await adminClient().from("daily_test_usage").insert({ user_id: gold.id, day: today(), module: "reading", part: 0, used: 2 });

  // Reading, Listening and Writing have no daily limit.
  await page.goto("/app/reading");
  await expect(page.getByRole("heading", { name: "Reading", level: 1 })).toBeVisible();
  await expect(page.getByTestId("daily-tests")).toHaveCount(0);
  await page.goto("/app/writing");
  await expect(page.getByRole("heading", { name: "Writing", level: 1 })).toBeVisible();
  await expect(page.getByTestId("daily-tests")).toHaveCount(0);

  await page.goto("/app/speaking");
  await expect(page.getByTestId("daily-tests")).toContainText("2 of 2 new full tests left today");
  await adminClient().from("daily_test_usage").insert({ user_id: gold.id, day: today(), module: "speaking", part: 2, used: 2 });
  await page.goto("/app/speaking");
  const note = page.getByTestId("daily-tests");
  await expect(note).toHaveAttribute("data-left", "0");
  await expect(note).toContainText("That's today's new Speaking tests");
  await expect(note.getByRole("link", { name: "Platinum gets 4 a day" })).toHaveAttribute("href", "/app/plans");

  await context.clearCookies();
  await student(context, baseURL!, "E2E Daily Free", "free");
  await page.goto("/app/speaking");
  await expect(page.getByRole("heading", { name: "Speaking", level: 1 })).toBeVisible();
  await expect(page.getByTestId("daily-tests")).toHaveCount(0);
});

test("F4: plans say tests in each section, no daily limits, and the real AI voice examiner", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByText("30+ tests in each section").first()).toBeVisible();
  await expect(page.getByText("50+ tests in each section").first()).toBeVisible();
  await expect(page.getByText("Band scores and feedback for Reading, Listening, Writing & Speaking").first()).toBeVisible();
  await expect(page.getByText("IELTS-style tests on many different topics").first()).toBeVisible();
  await expect(page.getByText(/a day/)).toHaveCount(0);
  await expect(page.getByText("Real AI voice examiner for Speaking").first()).toBeVisible();
  await expect(page.getByText(/AI-made|AI-generated/)).toHaveCount(0);
});

test("F3: mock test — the admin-built ones, start, a finished section comes back, the banner, give up", async ({ page, context, baseURL }) => {
  const gold = await publishedMockSet(`ui gold ${stamp}`, "gold", 1);
  const plat = await publishedMockSet(`ui plat ${stamp}`, "platinum", 2);
  try {
    // Gold: the Gold one can start, the Platinum one links to the plans.
    await student(context, baseURL!, "E2E Mock Gold", "gold");
    await page.goto("/app/mock");
    const card = (title: string) => page.getByTestId("mock-sets").getByRole("listitem").filter({ hasText: title });
    await expect(card(gold.title)).toHaveAttribute("data-state", "available");
    await expect(card(plat.title)).toHaveAttribute("data-state", "locked");
    await expect(card(plat.title).getByRole("link", { name: "Platinum" })).toHaveAttribute("href", "/app/plans");
    await context.clearCookies();

    const u = await student(context, baseURL!, "E2E Mock Platinum", "platinum");
    await page.goto("/app/mock");
    await expect(card(plat.title)).toHaveAttribute("data-state", "available");
    await card(plat.title).getByRole("button", { name: `Start ${plat.title}` }).click();
    const current = page.getByTestId("mock-current");
    await expect(current.getByRole("heading", { level: 2 })).toHaveText(plat.title);
    // Its own Listening test.
    await expect(current.locator("[data-module=listening]")).toHaveAttribute("data-state", "current");
    await expect(current.getByRole("link", { name: /^Listening: / })).toHaveAttribute("href", `/app/listening/${plat.listeningTestId}`);

    // The student takes it on its own page (here: saved directly) and comes back via the banner.
    await adminClient()
      .from("test_attempts")
      .insert({ user_id: u.id, module: "listening", test_id: plat.listeningTestId, raw_score: 32, band: 7.5, created_at: new Date(Date.now() + 1000).toISOString() });
    await page.goto("/app/reading");
    await expect(page.getByTestId("mock-banner")).toContainText("You have a mock test in progress.");
    await page.getByTestId("mock-banner").getByRole("link", { name: "Back to the mock test" }).click();
    await expect(current.locator("[data-module=listening]")).toHaveAttribute("data-state", "done");
    await expect(current.locator("[data-module=listening]")).toContainText("7.5");
    await expect(current.getByRole("link", { name: /^Reading: / })).toHaveAttribute("href", `/app/reading/${plat.readingTestId}`);

    // Giving up: it can be started again.
    await page.getByRole("button", { name: "Give up this mock test" }).click();
    await expect(page.getByText("You can start this mock test again later.")).toBeVisible();
    await page.getByRole("button", { name: "Give up", exact: true }).click();
    await expect(card(plat.title)).toHaveAttribute("data-state", "available");
    await expect(page.getByTestId("mock-current")).toHaveCount(0);
    await expect(page.getByTestId("mock-banner")).toHaveCount(0);
  } finally {
    const db = adminClient();
    for (const u of users) await db.from("mock_tests").delete().eq("user_id", u.id);
    await gold.cleanup();
    await plat.cleanup();
  }
});

test("F3: Free sees that mock tests are part of the paid plans", async ({ page, context, baseURL }) => {
  await student(context, baseURL!, "E2E Mock Free", "free");
  await page.goto("/app/mock");
  await expect(page.getByText("Full mock tests are part of Gold and Platinum.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Start / })).toHaveCount(0);
});

test("F2: Gold sees the voice examiner as a Platinum feature", async ({ page, context, baseURL }) => {
  await student(context, baseURL!, "E2E Live Gold", "gold");
  await page.goto("/app/speaking");
  const card = page.getByTestId("live-examiner-card");
  await expect(card).toContainText("Part of Platinum");
  await page.goto("/app/speaking/live");
  await expect(page.getByTestId("live-upgrade")).toContainText("part of Platinum");
});

/** A scripted Gemini Live: answers the app's signals and plays an examiner who asks questions. */
function fakeGemini(ws: WebSocketRoute, seen: string[], notes: string[] = []) {
  const silence = Buffer.alloc(2400).toString("base64"); // 50 ms of 24 kHz PCM
  let part = 0;
  let q = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const turn = (text: string) => {
    ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: silence } }] }, outputTranscription: { text } } }));
    ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
  };
  // Parts 1 and 3: the "student" answers for 2.5 s, then the examiner asks the next question.
  const nextLater = () => {
    const mine = part;
    timer = setTimeout(() => {
      if (part !== mine) return;
      ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: "This is my answer." } } }));
      turn(`Question ${++q}?`);
      nextLater();
    }, 2500);
  };
  ws.onMessage((raw) => {
    const m = JSON.parse(String(raw));
    if (m.setup) return void ws.send(JSON.stringify({ setupComplete: {} }));
    const text: string | undefined = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
    if (!text) return; // microphone audio
    // A note for the context ([ASKED IN PART …]): Gemini holds it for the next turn, no reply.
    if (m.clientContent.turnComplete === false) return void notes.push(text);
    seen.push(text);
    if (timer) clearTimeout(timer);
    if (text === "[BEGIN PART 1]") {
      part = 1;
      turn(`Hello. Question ${++q}?`);
      nextLater();
    } else if (text === "[BEGIN PART 2]") {
      part = 2;
      turn("Here is your topic.");
    } else if (text === "[PREPARATION OVER]") {
      turn("Please start speaking now.");
    } else if (text === "[BEGIN PART 3]") {
      part = 3;
      turn(`Thank you. Question ${++q}?`);
      nextLater();
    } else if (text === "[END TEST]") {
      part = 4;
      turn("That is the end of the Speaking test.");
    }
  });
}

test("F2: a 12-minute timer; a question not answered within 10 s moves on; Skip and Next question", async ({ page, context, baseURL }) => {
  test.skip(!stubAi, "needs the ai-stub (E2E_AI=1) for the token");
  test.setTimeout(90_000);
  const db = adminClient();
  const one = async (row: Record<string, unknown>) => {
    const { data, error } = await db.from("speaking_topics").insert(row as never).select("id").single();
    if (error) throw error;
    topicIds.push(data.id);
    return data.id as string;
  };
  const hometown = await one({ part: 1, title: `E2E silent hometown ${stamp}`, questions: ["Where is your hometown?", "Do you like it?"], status: "published" });
  const card = await one({ part: 2, title: `E2E silent a teacher ${stamp}`, cue_card_points: ["who", "what", "why"], status: "published" });
  const education = await one({ part: 3, title: `E2E silent education ${stamp}`, parent_topic_id: card, questions: ["What makes a good teacher?"], status: "published" });
  const u = await student(context, baseURL!, "E2E Live Silent", "platinum");
  const { error: grant } = await db.from("credit_buckets").insert({ user_id: u.id, source: "admin", granted: 100, remaining: 100 });
  if (grant) throw grant;

  // The examiner asks; the "student" never answers (no transcription).
  const seen: string[] = [];
  const answer: string[] = []; // activityStart / activityEnd: the app opens and closes each answer
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => {
    const silence = Buffer.alloc(2400).toString("base64");
    let q = 0;
    const turn = (text: string) => {
      ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: silence } }] }, outputTranscription: { text } } }));
      ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
    };
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw));
      if (m.setup) return void ws.send(JSON.stringify({ setupComplete: {} }));
      if (m.realtimeInput?.activityStart) answer.push("start");
      if (m.realtimeInput?.activityEnd) {
        answer.push("end");
        return void turn(`Thank you. Question ${++q}?`);
      }
      const text: string | undefined = m.clientContent?.turns?.[0]?.parts?.[0]?.text;
      if (!text || m.clientContent.turnComplete === false) return; // no reply to a context note
      seen.push(text);
      if (text === "[BEGIN PART 1]") turn(`Hello. Question ${++q}?`);
      else if (text === "[NO ANSWER]") turn(`Let's move on. Question ${++q}?`);
    });
  });

  await page.goto("/app/speaking/live");
  await expect(page.getByTestId("live-rules")).toContainText("The test takes 12 minutes. Answer each question within 10 seconds");
  await page.getByRole("button", { name: "Start the test" }).click();
  // A popup says the voice examiner costs more; "Don't show this again" is remembered.
  const ask = page.getByTestId("live-cost-dialog");
  await expect(ask).toContainText("The voice examiner costs more than other practice");
  await ask.getByLabel("Don't show this again").check();
  await ask.getByRole("button", { name: "Start now" }).click();
  expect(await page.evaluate(() => localStorage.getItem("prepora.live-cost-note.hidden"))).toBe("1");
  const live = page.getByTestId("live-test");
  await expect(live).toHaveAttribute("data-part", "1", { timeout: 30_000 });
  // The timer counts down from 12 minutes.
  await expect(page.getByTestId("live-timer")).toContainText(/^1[01]:\d\d left$/);
  await expect(page.getByTestId("live-answer-wait")).toContainText(/Start answering · \d+s/);
  // Ten silent seconds: the examiner is told to move on, and asks the next question.
  await expect.poll(() => seen, { timeout: 20_000 }).toContain("[NO ANSWER]");
  await expect(page.getByTestId("live-captions")).toContainText("Question 2", { timeout: 10_000 });
  await expect(page.getByTestId("live-answer-wait")).toBeVisible();

  // "Skip question": the examiner moves on at once.
  await page.getByRole("button", { name: "Skip question" }).click();
  await expect.poll(() => seen.filter((t) => t === "[NO ANSWER]").length).toBe(2);
  await expect(page.getByTestId("live-captions")).toContainText("Question 3", { timeout: 10_000 });

  // "Next question": the answer so far goes to the examiner, which closes it and replies.
  await expect(page.getByTestId("live-answer-wait")).toBeVisible();
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Next question" }).click();
  await expect.poll(() => answer).toEqual(["start", "end"]);
  await expect(page.getByTestId("live-captions")).toContainText("Question 4", { timeout: 10_000 });

  await page.getByRole("button", { name: "End test" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End test" }).click();
  await expect(page.getByTestId("live-stopped")).toBeVisible({ timeout: 30_000 });
  // Out of the way of the next test, which must get its own topics.
  await db.from("speaking_topics").update({ status: "archived" }).in("id", [hometown, card, education]);
});

test("F2: Platinum takes a full test with the live examiner, scored at the end", async ({ page, context, baseURL }) => {
  test.skip(!stubAi, "needs the ai-stub (E2E_AI=1) for the token and the scoring");
  test.setTimeout(180_000);
  const db = adminClient();
  const one = async (row: Record<string, unknown>) => {
    const { data, error } = await db.from("speaking_topics").insert(row as never).select("id").single();
    if (error) throw error;
    topicIds.push(data.id);
    return data.id as string;
  };
  await one({ part: 1, title: `E2E live hometown ${stamp}`, questions: ["Where is your hometown?", "Do you like it?", "Has it changed?", "Will you stay?"], status: "published" });
  const card = await one({ part: 2, title: `E2E live a teacher ${stamp}`, cue_card_points: ["who", "what they taught", "why you remember them"], status: "published" });
  await one({ part: 3, title: `E2E live education ${stamp}`, parent_topic_id: card, questions: ["What makes a good teacher?", "Should teachers earn more?", "Will AI replace teachers?", "Why?"], status: "published" });

  const u = await student(context, baseURL!, "E2E Live Platinum", "platinum");
  const { error: grant } = await db.from("credit_buckets").insert({ user_id: u.id, source: "admin", granted: 200, remaining: 200 });
  if (grant) throw grant;
  const seen: string[] = [];
  const notes: string[] = [];
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => fakeGemini(ws, seen, notes));

  await page.goto("/app/speaking/live");
  await page.getByRole("button", { name: "Start the test" }).click();
  await page.getByTestId("live-cost-dialog").getByRole("button", { name: "Start now" }).click();

  const live = page.getByTestId("live-test");
  await expect(live).toHaveAttribute("data-part", "1", { timeout: 30_000 });
  // Five Part 1 answers, then the app moves on to Part 2 by itself.
  await expect(live).toHaveAttribute("data-part", "2", { timeout: 40_000 });
  await expect(page.getByTestId("live-card")).toContainText("E2E live a teacher");
  await expect(live).toHaveAttribute("data-floor", "prep");
  await page.getByRole("button", { name: "I'm ready" }).click();
  await expect(live).toHaveAttribute("data-floor", "long_turn");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "I've finished" }).click();
  await expect(live).toHaveAttribute("data-part", "3");
  await expect(page.getByTestId("live-captions")).not.toBeEmpty();

  // After five Part 3 answers the test ends; answers are uploaded and the three parts scored.
  await page.waitForURL(/\/app\/speaking\/sessions\//, { timeout: 120_000 });
  await expect(page.getByRole("heading", { name: "Full test results" })).toBeVisible();
  expect(seen).toEqual(["[BEGIN PART 1]", "[BEGIN PART 2]", "[PREPARATION OVER]", "[BEGIN PART 3]", "[END TEST]"]);
  // Before each answer, the questions asked so far in the part (the examiner never repeats one).
  expect(notes[0]).toBe('[ASKED IN PART 1: 1. "Hello. Question 1?"]');
  expect(notes[1]).toBe('[ASKED IN PART 1: 1. "Hello. Question 1?" 2. "Question 2?"]');
  expect(notes.some((n) => n.startsWith('[ASKED IN PART 3: 1. "Thank you. Question'))).toBe(true);

  const { data: session } = await db.from("speaking_sessions").select("status, live_ended_reason, live_transcript").eq("user_id", u.id).single();
  expect(session?.status).toBe("completed");
  expect(session?.live_ended_reason).toBe("completed");
  const events = session?.live_transcript as { type: string; audio_path?: string }[];
  expect(events.filter((e) => e.type === "student" && e.audio_path).length).toBeGreaterThanOrEqual(9);
});
