import { describe, expect, it } from "vitest";
import {
  LIVE_CONTROL,
  LIVE_PLAN,
  livePlanStep,
  SpeechStart,
  audioMessage,
  activityEndMessage,
  activityStartMessage,
  micChunk,
  bytesToBase64,
  controlMessage,
  askedNote,
  contextMessage,
  liveAnswerPath,
  liveSocketUrl,
  parseServerMessage,
  partAnswers,
  pcm16ToFloat32,
  questionText,
  isClosingLine,
  setupMessage,
  toPcm16,
  TranscriptLog,
  type LiveAnswer,
} from "./live";
import { creditErrorView, resetTimeText } from "../credits";

describe("Gemini Live messages (M10-F2)", () => {
  it("opens the constrained endpoint with the token", () => {
    expect(liveSocketUrl("auth_tokens/a b")).toBe(
      "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=auth_tokens%2Fa%20b",
    );
    expect(JSON.parse(setupMessage("gemini-3.8-live"))).toEqual({ setup: { model: "models/gemini-3.8-live" } });
    expect(JSON.parse(controlMessage("[BEGIN PART 1]")).clientContent.turns[0].parts[0].text).toBe("[BEGIN PART 1]");
    expect(JSON.parse(audioMessage("AAA=")).realtimeInput.audio.mimeType).toBe("audio/pcm;rate=16000");
  });

  it("reads server messages", () => {
    expect(parseServerMessage('{"setupComplete":{}}').setupComplete).toBe(true);
    const m = parseServerMessage(
      JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AQI=" } }] }, outputTranscription: { text: "Hello" }, turnComplete: true } }),
    );
    expect(m).toMatchObject({ audio: ["AQI="], examinerText: "Hello", turnComplete: true, interrupted: false });
    expect(parseServerMessage('{"serverContent":{"inputTranscription":{"text":"I live"}}}').studentText).toBe("I live");
    expect(parseServerMessage("not json").audio).toEqual([]);
  });
});

describe("audio conversion", () => {
  it("down-samples 48 kHz to 16 kHz 16-bit PCM", () => {
    const pcm = toPcm16(new Float32Array(48).fill(0.5), 48_000);
    expect(pcm.length).toBe(16);
    expect(pcm[0]).toBe(Math.round(0.5 * 0x7fff));
    expect(toPcm16(new Float32Array([2, -2]), 16_000)).toEqual(new Int16Array([0x7fff, -0x8000]));
  });

  it("round-trips PCM through base64", () => {
    const pcm = new Int16Array([0, 16384, -16384, -32768]);
    const back = pcm16ToFloat32(bytesToBase64(new Uint8Array(pcm.buffer)));
    expect(Array.from(back)).toEqual([0, 0.5, -0.5, -1]);
  });
});

describe("answers for scoring", () => {
  const blob = new Blob(["x"]);
  const a = (part: 1 | 2 | 3, n: number, uploaded = true): LiveAnswer => ({
    part,
    question: `Question ${n}?`,
    text: "",
    seconds: 12.4,
    blob,
    recorderType: "audio/webm",
    ...(uploaded ? { audioPath: `u/p${part}-${n}.webm` } : {}),
  });

  it("keeps uploaded answers of the part, at most 5", () => {
    const list = [a(1, 1), a(1, 2), a(2, 1), a(1, 3, false), a(1, 4), a(1, 5), a(1, 6), a(1, 7)];
    const p1 = partAnswers(list, 1);
    expect(p1.map((x) => x.audio_path)).toEqual(["u/p1-1.webm", "u/p1-2.webm", "u/p1-4.webm", "u/p1-5.webm", "u/p1-6.webm"]);
    expect(p1[0]).toEqual({ question: "Question 1?", audio_path: "u/p1-1.webm", duration_sec: 12 });
  });

  it("keeps a long examiner turn's question (the end) within 300 characters", () => {
    const q = questionText(`Thank you. ${"That is interesting. ".repeat(20)}What do you like about your hometown?`);
    expect(q.length).toBe(300);
    expect(q.endsWith("What do you like about your hometown?")).toBe(true);
  });

  it("names recordings in the student's folder", () => {
    expect(liveAnswerPath("u1", "12345678-aaaa", 3, 2, "webm", "abcd")).toBe("u1/live-12345678-p3-2-abcd.webm");
  });

  it("logs events in time order and ends last", () => {
    const log = new TranscriptLog(1000);
    log.part(1, 1000);
    log.examiner(1, "Where are you from?", 2000);
    const ev = log.student(1, "Pune.", 1500); // a late clock never goes backwards
    log.attachRecording(ev, "u/a.webm");
    const events = log.end("completed", 9000);
    expect(events.map((e) => e.at_ms)).toEqual([0, 1000, 1000, 8000]);
    expect(events[2]).toMatchObject({ type: "student", audio_path: "u/a.webm" });
    expect(events.at(-1)).toEqual({ type: "ended", reason: "completed", at_ms: 8000 });
  });
});

describe("SpeechStart: has the student started to answer?", () => {
  const run = (levels: number[], step = 100) => {
    const d = new SpeechStart();
    return levels.map((l, i) => d.feed(l, i * step));
  };

  it("a voice in a quiet room: yes, after about 300 ms", () => {
    const out = run([0.01, 0.01, 0.01, 0.3, 0.4, 0.35, 0.3, 0.4]);
    expect(out.slice(0, 5)).toEqual([false, false, false, false, false]);
    expect(out.at(-1)).toBe(true);
  });

  it("a steady noise (a fan, a test tone) is never an answer", () => {
    expect(run(Array(100).fill(0.25)).some(Boolean)).toBe(false);
  });

  it("a voice over a steady noise: yes", () => {
    expect(run([...Array(20).fill(0.1), 0.5, 0.6, 0.5, 0.55, 0.6]).at(-1)).toBe(true);
  });

  it("a single click: no", () => {
    expect(run([0.01, 0.01, 0.8, 0.01, 0.01, 0.01, 0.01]).some(Boolean)).toBe(false);
  });

  it("once heard, stays heard through pauses", () => {
    expect(run([0.01, 0.4, 0.4, 0.4, 0.4, 0.4, 0.01, 0.01, 0.01]).at(-1)).toBe(true);
  });

  it("counts the silence since the voice was last heard (a pause between words isn't the end)", () => {
    const d = new SpeechStart();
    let t = 0;
    const feed = (level: number, n: number) => {
      for (let i = 0; i < n; i++) d.feed(level, (t += 100));
    };
    feed(0.01, 5);
    expect(d.silentFor(t)).toBe(0); // not started
    feed(0.4, 10);
    feed(0.01, 15); // a 1.5 s pause
    expect(d.silentFor(t)).toBe(1500);
    feed(0.4, 5);
    expect(d.silentFor(t)).toBe(0);
  });

  it("a long answer stays a voice (the quiet level doesn't rise to it)", () => {
    const d = new SpeechStart();
    let t = 0;
    for (let i = 0; i < 5; i++) d.feed(0.01, (t += 100));
    // A minute of talking: words, with short dips between them.
    for (let i = 0; i < 600; i++) d.feed(i % 5 === 4 ? 0.02 : 0.3, (t += 100));
    expect(d.silentFor(t)).toBeLessThanOrEqual(100);
  });

  it("transcribed words count as speaking", () => {
    const d = new SpeechStart();
    d.hear(1000);
    expect(d.heard).toBe(true);
    expect(d.silentFor(3000)).toBe(2000);
  });
});

describe("the 12-minute plan", () => {
  it("moves Part 1 on at 4 minutes, closes Part 3 30 s before the end, stops at 12 minutes", () => {
    expect(LIVE_PLAN).toEqual({ part1End: 240, part3End: 690, end: 720 });
    expect(livePlanStep(239, 1)).toBe("none");
    expect(livePlanStep(240, 1)).toBe("part2");
    expect(livePlanStep(400, 2)).toBe("none");
    expect(livePlanStep(689, 3)).toBe("none");
    expect(livePlanStep(690, 3)).toBe("close");
    expect(livePlanStep(720, 3)).toBe("stop");
    expect(livePlanStep(720, 2)).toBe("stop");
  });

  it("a shorter session (few live minutes left) closes and stops earlier", () => {
    expect(livePlanStep(270, 3, 300)).toBe("close");
    expect(livePlanStep(300, 1, 300)).toBe("stop");
  });

  it("has a signal for an unanswered question", () => {
    expect(LIVE_CONTROL.noAnswer).toBe("[NO ANSWER]");
  });
});

describe("daily tests dialog (M10-F1)", () => {
  it("tells Gold about Platinum, not Platinum", () => {
    const gold = creditErrorView({ code: "daily_tests_reached", details: { limit: 2, used: 2, resets_at: "2026-12-01T18:30:00Z" } });
    expect(gold.detail).toMatch(/^You've done 2 of 2 today\. More from .+\. Platinum gets 4 a day\.$/);
    expect(gold.actions).toHaveLength(1);
    const plat = creditErrorView({ code: "daily_tests_reached", details: { limit: 4 } });
    expect(plat.detail).toBe("You've done 4 of 4 today. More tomorrow.");
    expect(plat.actions).toHaveLength(0);
  });

  it("says midnight for midnight", () => {
    expect(resetTimeText("2026-12-01T18:30:00Z", "Asia/Kolkata")).toBe("midnight");
    expect(resetTimeText("2026-12-01T00:00:00Z", "UTC")).toBe("midnight");
    expect(resetTimeText("2026-12-01T05:30:00Z", "UTC")).toBe("5:30 am");
  });
});

describe("the microphone goes to the examiner only during the answer", () => {
  it("sends it while the answer is open, holds it on the student's turn before that, drops it otherwise", () => {
    expect(micChunk("student", false, true)).toBe("send");
    expect(micChunk("student", false, false)).toBe("hold");
    expect(micChunk("student", true, false)).toBe("drop");
    expect(micChunk("examiner", false, true)).toBe("drop");
    expect(micChunk("prep", false, false)).toBe("drop");
    expect(micChunk("long_turn", false, false)).toBe("drop");
  });
  it("the app opens and closes the answer (Gemini's own voice detection is off)", () => {
    expect(JSON.parse(activityStartMessage())).toEqual({ realtimeInput: { activityStart: {} } });
    expect(JSON.parse(activityEndMessage())).toEqual({ realtimeInput: { activityEnd: {} } });
  });
});

describe("the examiner's closing line ends the test", () => {
  it("recognises it however it's phrased", () => {
    expect(isClosingLine("Thank you. That is the end of the Speaking test.")).toBe(true);
    expect(isClosingLine("Thank you very much. That's the end of the test.")).toBe(true);
    expect(isClosingLine("OK, this is the end of the speaking\ntest.")).toBe(true);
  });
  it("isn't fooled by a question", () => {
    expect(isClosingLine("What do you think will happen at the end of the decade?")).toBe(false);
    expect(isClosingLine("Thank you. Now, let's talk about the test of time.")).toBe(false);
  });
});

describe("the examiner always knows what it has asked", () => {
  it("lists the part's questions in order, the current one last", () => {
    expect(askedNote(1, ["Hello, I'm your examiner. Where are you from?", 'Do you like "home"?'])).toBe(
      `[ASKED IN PART 1: 1. "Hello, I'm your examiner. Where are you from?" 2. "Do you like 'home'?"]`,
    );
  });
  it("is a note for the context: the examiner doesn't reply to it", () => {
    expect(JSON.parse(contextMessage("[ASKED IN PART 3: 1. \"Why?\"]"))).toEqual({
      clientContent: { turns: [{ role: "user", parts: [{ text: '[ASKED IN PART 3: 1. "Why?"]' }] }], turnComplete: false },
    });
  });
});
