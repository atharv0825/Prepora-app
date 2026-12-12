import { describe, expect, it } from "vitest";
import { lowStockSummary, stockDays, stockRows, type StockCounts } from "./content-stock";

const counts: StockCounts = {
  reading: 119,
  listening: 120,
  writing: { t1: 400, t2: 130 },
  speaking: { p1: 150, p2: 121, p3: 400 },
};

describe("content stock (M10-A1)", () => {
  it("days = pieces ÷ 4 a day, the scarcest piece deciding", () => {
    expect(stockDays([120])).toBe(30);
    expect(stockDays([119])).toBe(29);
    expect(stockDays([400, 130])).toBe(32);
    expect(stockDays([])).toBe(0);
  });

  it("one row per section, flagged below 30 days", () => {
    const rows = stockRows(counts);
    expect(rows.map((r) => [r.module, r.days, r.low])).toEqual([
      ["Reading", 29, true],
      ["Listening", 30, false],
      ["Writing", 32, false],
      ["Speaking", 30, false],
    ]);
    expect(rows[2]!.limitedBy).toBe("Task 2");
    expect(rows[3]!.limitedBy).toBe("Part 2 cards");
    expect(rows[0]!.limitedBy).toBeNull();
  });

  it("summarises the low sections", () => {
    expect(lowStockSummary(stockRows(counts))).toEqual(["Reading: 29 days"]);
  });
});
