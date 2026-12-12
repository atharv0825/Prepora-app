import { describe, expect, it } from "vitest";
import { MockSetInput, type MockPartOptions, mockSetPublishProblems, nextFreeSunday, sundayLabel, upcomingSundays } from "./admin-mock";
import { MockSetSummary, MockTest, mockSetState, NextMockRelease } from "./mock-test";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const options: MockPartOptions = {
  listening: [{ id: id(1), title: "Academic Test 1", published: true }],
  reading: [{ id: id(2), title: "Academic Test 1", published: true }],
  writing_t1: [{ id: id(3), title: "Bar chart", published: false }],
  writing_t2: [{ id: id(4), title: "Remote work", published: true }],
};

describe("admin mock test form", () => {
  it("reads the form: empty pickers are null, the order is a number", () => {
    const parsed = MockSetInput.parse({
      title: " Mock test 1 ",
      min_plan: "gold",
      sort_order: "2",
      listening_test_id: id(1),
      reading_test_id: "",
      writing_t1_task_id: "",
      writing_t2_task_id: "",
    });
    expect(parsed).toMatchObject({ title: "Mock test 1", min_plan: "gold", sort_order: 2, listening_test_id: id(1), reading_test_id: null });
    expect(MockSetInput.safeParse({ ...parsed, min_plan: "free" }).success).toBe(false);
  });

  it("publishing needs all four parts, each published (no Speaking)", () => {
    const set = { listening_test_id: id(1), reading_test_id: null, writing_t1_task_id: id(3), writing_t2_task_id: id(4) };
    expect(mockSetPublishProblems(set, options)).toEqual(["Choose the Reading test (Academic).", "Publish the Writing Task 1 (Academic) first."]);
    expect(mockSetPublishProblems({ ...set, reading_test_id: id(2), writing_t1_task_id: id(9) }, options)).toEqual([
      "The Writing Task 1 (Academic) isn't available any more: choose another.",
    ]);
    expect(MockSetInput.safeParse({ title: "M", min_plan: "gold", sort_order: 1, speaking_card_id: null }).success).toBe(false);
  });

  it("the queue: Sundays after today, the first one free", () => {
    expect(upcomingSundays("2026-12-09", 3)).toEqual(["2026-12-13", "2026-12-20", "2026-12-27"]); // a Wednesday
    expect(upcomingSundays("2026-12-13", 2)).toEqual(["2026-12-20", "2026-12-27"]); // a Sunday: from the next one
    expect(upcomingSundays("2026-12-26", 1)).toEqual(["2026-12-27"]);
    expect(nextFreeSunday("2026-12-09", ["2026-12-13", null, "2026-12-27"])).toBe("2026-12-20");
    expect(sundayLabel("2026-12-13")).toBe("Sun, 13 Dec 2026");
  });
});

describe("student mock tests", () => {
  it("a mock test row may name its set", () => {
    const row = {
      id: id(10), test_type: "academic", status: "in_progress", listening_attempt_id: null, reading_attempt_id: null,
      writing_t1_submission_id: null, writing_t2_submission_id: null, speaking_session_id: null, speaking_part_session_ids: null,
      listening_band: null, reading_band: null, writing_band: null, speaking_band: null, overall_band: null,
      started_at: "2026-12-09T10:00:00+00:00", finished_at: null,
    };
    expect(MockTest.parse({ ...row, set_id: id(20) }).set_id).toBe(id(20));
    expect(MockTest.parse(row).set_id).toBeNull(); // old free-form mock tests
  });

  it("state: completed, in progress, available or another plan's", () => {
    const base = MockSetSummary.parse({
      id: id(20), title: "Mock test 1", test_type: "academic", min_plan: "platinum", sort_order: 1, open: false,
      listening: { id: id(1), title: "L" }, reading: { id: id(2), title: "R" }, writing_t1: { id: id(3), title: "W1" },
      writing_t2: { id: id(4), title: "W2" }, mine: null,
    });
    expect(mockSetState(base)).toBe("locked");
    expect(mockSetState({ ...base, open: true })).toBe("available");
    expect(mockSetState({ ...base, open: true, mine: { mock_test_id: id(10), status: "in_progress", overall_band: null, finished_at: null } })).toBe("in_progress");
    expect(mockSetState({ ...base, open: true, mine: { mock_test_id: id(10), status: "abandoned", overall_band: null, finished_at: null } })).toBe("available");
    expect(mockSetState({ ...base, open: true, mine: { mock_test_id: id(10), status: "completed", overall_band: 7, finished_at: "2026-12-09T12:00:00+00:00" } })).toBe("completed");
  });

  it("the next release, as the database sends it", () => {
    expect(NextMockRelease.parse(null)).toBeNull();
    expect(NextMockRelease.parse({ publish_on: "2026-12-13", at: "2026-12-13T00:30:00+00:00", count: 1 })).toEqual({
      publish_on: "2026-12-13",
      at: "2026-12-13T00:30:00+00:00",
      count: 1,
    });
  });
});
