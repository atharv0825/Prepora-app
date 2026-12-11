import { describe, expect, it } from "vitest";
import { funnelRows, percent, periodDays } from "./beta-review";

describe("beta review", () => {
  it("reads the period from ?days=, 7 by default", () => {
    expect(periodDays("14")).toBe(14);
    expect(periodDays("3650")).toBe(3650);
    expect(periodDays("9")).toBe(7);
    expect(periodDays(undefined)).toBe(7);
  });

  it("gives each funnel step its share of the step before", () => {
    const rows = funnelRows({ invited: 20, signed_up: 10, onboarded: 8, first_test: 6, first_ai_result: 3, paid: 0 });
    expect(rows.map((r) => [r.key, r.count, r.ofPrevious])).toEqual([
      ["invited", 20, null],
      ["signed_up", 10, 50],
      ["onboarded", 8, 80],
      ["first_test", 6, 75],
      ["first_ai_result", 3, 50],
      ["paid", 0, 0],
    ]);
  });

  it("has no percent of nothing", () => {
    expect(percent(3, 0)).toBeNull();
    expect(percent(1, 3)).toBe(33);
  });
});
