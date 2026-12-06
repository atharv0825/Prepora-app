import { describe, expect, it } from "vitest";
import { ExaminerLiveRequest, ExaminerLiveStartResponse, liveExtraTestsFor, liveSecondsLeft, liveSessionIsExtra, liveSessionRefunds, type LiveTranscriptEvent, liveVoiceCredits } from "./examiner-live";

const U = "00000000-0000-4000-8000-000000000001";
const S = "00000000-0000-4000-8000-000000000002";
const R = "00000000-0000-4000-8000-000000000003";

const events: LiveTranscriptEvent[] = [
  { type: "part_started", part: 1, at_ms: 0 },
  { type: "examiner", part: 1, text: "Do you work or study?", at_ms: 1000 },
  { type: "student", part: 1, text: "I study engineering.", at_ms: 4000, audio_path: `${U}/live-p1-1.webm` },
  { type: "part_started", part: 2, at_ms: 60_000 },
  { type: "part_started", part: 3, at_ms: 300_000 },
  { type: "ended", reason: "completed", at_ms: 700_000 },
];

function finish(over: Partial<{ events: unknown[] }> = {}) {
  return ExaminerLiveRequest.safeParse({ action: "finish", session_id: S, reservation_id: R, events, ...over });
}

describe("examiner-live (M10-C2)", () => {
  it("accepts start and a well-formed finish", () => {
    expect(ExaminerLiveRequest.safeParse({ action: "start", session_id: S }).success).toBe(true);
    expect(finish().success).toBe(true);
  });

  it("needs the session to end last, in time order, parts forward only", () => {
    expect(finish({ events: events.slice(0, -1) }).success).toBe(false);
    expect(finish({ events: [events[1], events[0], events.at(-1)] }).success).toBe(false);
    expect(finish({ events: [events[4], events[1], events.at(-1)] }).success).toBe(false);
    expect(finish({ events: [events.at(-1), ...events] }).success).toBe(false);
  });

  it("refuses a recording outside speaking-audio", () => {
    const bad = [{ ...events[2], audio_path: "../other/file.webm" }, events.at(-1)];
    expect(finish({ events: bad }).success).toBe(false);
  });

  it("refunds only when the session broke off on our side", () => {
    expect(liveSessionRefunds("connection_lost")).toBe(true);
    expect(liveSessionRefunds("expired")).toBe(true);
    expect(liveSessionRefunds("completed")).toBe(false);
    expect(liveSessionRefunds("student_ended")).toBe(false);
  });

  it("parses a start response with the locked topics", () => {
    const ok = ExaminerLiveStartResponse.safeParse({
      reservation_id: R,
      credits: 4,
      token: "auth_tokens/abc",
      expires_at: "2026-12-01T10:12:00Z",
      max_seconds: 720,
      extra: false,
      model: "gemini-live",
      voice: "Kore",
      topics: {
        part1_topic_id: S,
        part2: { topic_id: R, title: "Describe a place you like to visit", points: ["where it is", "why you like it"] },
        part3_topic_id: U,
      },
    });
    expect(ok.success).toBe(true);
  });

  it("counts the live seconds left this month, never below 0", () => {
    expect(liveSecondsLeft({ limit_minutes: 120, used_seconds: 0 })).toBe(7200);
    expect(liveSecondsLeft({ limit_minutes: 120, used_seconds: 6600 })).toBe(600);
    expect(liveSecondsLeft({ limit_minutes: 120, used_seconds: 9000 })).toBe(0);
    expect(liveSecondsLeft({ limit_minutes: 0, used_seconds: 0 })).toBe(0);
  });

  it("moves to extra minutes once fewer than 3 included minutes are left", () => {
    expect(liveSessionIsExtra({ limit_minutes: 120, used_seconds: 7020 })).toBe(false);
    expect(liveSessionIsExtra({ limit_minutes: 120, used_seconds: 7021 })).toBe(true);
    expect(liveSessionIsExtra({ limit_minutes: 120, used_seconds: 9000 })).toBe(true);
  });

  it("charges by the time used (extra minutes at 25 for 12 minutes), and says how many tests credits buy", () => {
    expect([0, 180, 181, 720, 1200].map((s) => liveVoiceCredits(s, true))).toEqual([1, 7, 7, 25, 25]);
    // Included: a 6-minute test costs half a full one (was 16 of 20).
    expect([0, 96, 360, 377, 720].map((s) => liveVoiceCredits(s))).toEqual([1, 3, 10, 11, 20]);
    // A 12-minute extra test: 25 credits for the examiner + 15 to score it = 40.
    expect([0, 39, 40, 80, 160, 200].map((c) => liveExtraTestsFor(c, 15))).toEqual([0, 0, 1, 2, 4, 5]);
  });
});
