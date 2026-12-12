// Content stock (M10-A1). Pure, unit-tested.
//
// A Platinum student may start 4 NEW full tests a day in each section (plans.limits.
// daily_full_tests), so published content runs out: days of new tests = pieces ÷ 4, and for a
// section made of several pieces (Writing: Task 1 + Task 2; Speaking: Parts 1, 2 and 3) the
// scarcest piece decides. Below 30 days, the section is flagged. Academic only: old General
// Training tests and tasks aren't shown to students, so they aren't counted.

export const STOCK_DAILY = 4;
export const STOCK_WARN_DAYS = 30;

export type StockCounts = {
  reading: number;
  listening: number;
  writing: { t1: number; t2: number };
  speaking: { p1: number; p2: number; p3: number };
};

export type StockRow = {
  module: "Reading" | "Listening" | "Writing" | "Speaking";
  pieces: { label: string; count: number }[];
  /** Days of new full tests at STOCK_DAILY a day (the scarcest piece). */
  days: number;
  low: boolean;
  /** The piece that limits the days, when there's more than one. */
  limitedBy: string | null;
};

/** Days of new tests for a set of pieces at `daily` a day. */
export function stockDays(counts: readonly number[], daily: number = STOCK_DAILY): number {
  if (!counts.length || daily <= 0) return 0;
  return Math.floor(Math.min(...counts) / daily);
}

function row(module: StockRow["module"], pieces: StockRow["pieces"]): StockRow {
  const days = stockDays(pieces.map((p) => p.count));
  const scarcest = pieces.reduce((a, b) => (b.count < a.count ? b : a));
  return { module, pieces, days, low: days < STOCK_WARN_DAYS, limitedBy: pieces.length > 1 ? scarcest.label : null };
}

export function stockRows(c: StockCounts): StockRow[] {
  return [
    row("Reading", [{ label: "Tests", count: c.reading }]),
    row("Listening", [{ label: "Tests", count: c.listening }]),
    row("Writing", [
      { label: "Task 1", count: c.writing.t1 },
      { label: "Task 2", count: c.writing.t2 },
    ]),
    row("Speaking", [
      { label: "Part 1 sets", count: c.speaking.p1 },
      { label: "Part 2 cards", count: c.speaking.p2 },
      { label: "Part 3 discussions", count: c.speaking.p3 },
    ]),
  ];
}

/** "Writing: 12 days" lines for the warning at the top. */
export function lowStockSummary(rows: readonly StockRow[]): string[] {
  return rows.filter((r) => r.low).map((r) => `${r.module}: ${r.days} ${r.days === 1 ? "day" : "days"}`);
}
