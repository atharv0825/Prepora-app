import { describe, expect, it } from "vitest";
import { canTakeMockModule, mockOverallBand, mockStage, mockStageAfter, mockWritingBand } from "./mock-test";
import { MockTest, mockTestStage } from "../api/mock-test";

describe("mock test state machine (M10-C1)", () => {
  it("runs Listening → Reading → Writing → Speaking → finished", () => {
    expect(mockStage({})).toBe("listening");
    expect(mockStageAfter({}, "listening", 7)).toBe("reading");
    expect(mockStageAfter({ listening: 7 }, "reading", 6.5)).toBe("writing");
    expect(mockStageAfter({ listening: 7, reading: 6.5 }, "writing", 6)).toBe("speaking");
    expect(mockStageAfter({ listening: 7, reading: 6.5, writing: 6 }, "speaking", 6.5)).toBe("finished");
  });

  it("never skips ahead or goes back", () => {
    expect(canTakeMockModule({}, "reading")).toBe(false);
    expect(canTakeMockModule({ listening: 7 }, "listening")).toBe(false);
    expect(() => mockStageAfter({}, "writing", 6)).toThrow(/can't be taken now/);
  });

  it("weights Writing Task 2 twice", () => {
    expect(mockWritingBand(6, 7)).toBe(6.5); // 20/3 = 6.67
    expect(mockWritingBand(7, 6)).toBe(6.5); // 19/3 = 6.33
    expect(mockWritingBand(5, 5)).toBe(5);
  });

  it("gives the IELTS-rounded overall band only when finished", () => {
    expect(mockOverallBand({ listening: 7, reading: 6.5, writing: 6 })).toBeNull();
    expect(mockOverallBand({ listening: 7, reading: 6.5, writing: 6, speaking: 6.5 })).toBe(6.5); // 6.5
    expect(mockOverallBand({ listening: 6.5, reading: 6.5, writing: 5, speaking: 7 })).toBe(6.5); // 6.25 → 6.5
    expect(mockOverallBand({ listening: 6, reading: 6.5, writing: 6, speaking: 6 })).toBe(6); // 6.125 → 6
  });

  it("reads a row's stage", () => {
    const row = MockTest.parse({
      id: "00000000-0000-4000-8000-000000000001",
      test_type: "academic",
      status: "in_progress",
      listening_attempt_id: "00000000-0000-4000-8000-000000000002",
      reading_attempt_id: null,
      writing_t1_submission_id: null,
      writing_t2_submission_id: null,
      speaking_session_id: null,
      speaking_part_session_ids: null,
      listening_band: 7,
      reading_band: null,
      writing_band: null,
      speaking_band: null,
      overall_band: null,
      started_at: "2026-12-01T10:00:00Z",
      finished_at: null,
    });
    expect(mockTestStage(row)).toBe("reading");
    expect(mockTestStage({ ...row, status: "abandoned" })).toBe("finished");
  });
});
