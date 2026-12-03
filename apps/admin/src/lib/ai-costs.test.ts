import { describe, expect, it } from "vitest";
import { type CostRow, overBudget, usd, weekActions, weekLabel, weekTotals } from "./ai-costs";

const row = (week: string, action: string, credits: number, cost: number, extra: Partial<CostRow> = {}): CostRow => ({
  week_start: week,
  action_key: action,
  calls: 1,
  failed: 0,
  credits,
  cost_usd: cost,
  cost_per_credit: credits ? cost / credits : null,
  estimated: action === "premium_voice",
  ...extra,
});

describe("weekTotals", () => {
  it("adds up each week, newest first, and compares cost per credit with $0.01", () => {
    const totals = weekTotals([
      row("2026-11-23", "writing_t2", 10, 0.05),
      row("2026-11-30", "writing_t2", 5, 0.04),
      row("2026-11-30", "premium_voice", 6, 0.132, { failed: 1 }),
    ]);
    expect(totals.map((t) => t.week)).toEqual(["2026-11-30", "2026-11-23"]);
    expect(totals[0]).toMatchObject({ calls: 2, failed: 1, credits: 11, estimated: true, overBudget: true });
    expect(totals[0]!.perCredit).toBeCloseTo(0.172 / 11, 6);
    expect(totals[1]).toMatchObject({ perCredit: 0.005, overBudget: false, estimated: false });
  });

  it("a week with no credits kept has no cost per credit", () => {
    expect(weekTotals([row("2026-11-30", "ocr", 0, 0.01)])[0]).toMatchObject({ perCredit: null, overBudget: false });
  });
});

it("weekActions: one week, most expensive first", () => {
  const rows = [row("2026-11-30", "a", 1, 0.01), row("2026-11-30", "b", 1, 0.05), row("2026-11-23", "c", 1, 1)];
  expect(weekActions(rows, "2026-11-30").map((r) => r.action_key)).toEqual(["b", "a"]);
});

it("overBudget is over $0.01 a credit, not at it", () => {
  expect(overBudget(0.01)).toBe(false);
  expect(overBudget(0.0101)).toBe(true);
  expect(overBudget(null)).toBe(false);
});

it("usd shows small amounts to 4 places", () => {
  expect(usd(0.0084)).toBe("$0.0084");
  expect(usd(1.234)).toBe("$1.23");
});

it("weekLabel spans Monday to Sunday", () => {
  expect(weekLabel("2026-11-30")).toBe("30 Nov – 6 Dec 2026");
});
