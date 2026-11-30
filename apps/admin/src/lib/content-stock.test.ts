import { describe, expect, it } from "vitest";
import { lowStockSummary, stockDays, stockRows, type StockCounts } from "./content-stock";

const counts: StockCounts = {
  reading: { academic: 200, general: 119 },
  listening: 120,
  writing: { t1Academic: 400, t1General: 3, t2: 130 },
  speaking: { p1: 150, p2: 121, p3: 400 },
};

describe("content stock (M10-A1)", () => {
  it("days = pieces ÷ 4 a day, the scarcest piece deciding", () => {
    expect(stockDays([120])).toBe(30);
    expect(stockDays([119])).toBe(29);
    expect(stockDays([400, 130])).toBe(32);
    expect(stockDays([])).toBe(0);
  });

  it("one row per section and test type, flagged below 30 days", () => {
    const rows = stockRows(counts);
    expect(rows.map((r) => [r.module, r.testType, r.days, r.low])).toEqual([
      ["Reading", "Academic", 50, false],
      ["Reading", "General Training", 29, true],
      ["Listening", "Both", 30, false],
      ["Writing", "Academic", 32, false],
      ["Writing", "General Training", 0, true],
      ["Speaking", "Both", 30, false],
    ]);
    expect(rows[4]!.limitedBy).toBe("Task 1 (General Training)");
    expect(rows[5]!.limitedBy).toBe("Part 2 cards");
    expect(rows[0]!.limitedBy).toBeNull();
  });

  it("summarises the low sections", () => {
    expect(lowStockSummary(stockRows(counts))).toEqual(["Reading (General Training): 29 days", "Writing (General Training): 0 days"]);
  });
});
