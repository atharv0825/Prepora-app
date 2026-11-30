// Content stock (M10-A1). Pure, unit-tested.
//
// A Platinum student may start 4 NEW full tests a day in each section (plans.limits.
// daily_full_tests), so published content runs out: days of new tests = pieces ÷ 4, and for a
// section made of several pieces (Writing: Task 1 + Task 2; Speaking: Parts 1, 2 and 3) the
// scarcest piece decides. Below 30 days, the section is flagged.

export const STOCK_DAILY = 4;
export const STOCK_WARN_DAYS = 30;

export type StockCounts = {
  reading: { academic: number; general: number };
  listening: number;
  writing: { t1Academic: number; t1General: number; t2: number };
  speaking: { p1: number; p2: number; p3: number };
};

export type StockRow = {
  module: "Reading" | "Listening" | "Writing" | "Speaking";
  testType: "Academic" | "General Training" | "Both";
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

function row(module: StockRow["module"], testType: StockRow["testType"], pieces: StockRow["pieces"]): StockRow {
  const days = stockDays(pieces.map((p) => p.count));
  const scarcest = pieces.reduce((a, b) => (b.count < a.count ? b : a));
  return { module, testType, pieces, days, low: days < STOCK_WARN_DAYS, limitedBy: pieces.length > 1 ? scarcest.label : null };
}

export function stockRows(c: StockCounts): StockRow[] {
  return [
    row("Reading", "Academic", [{ label: "Tests", count: c.reading.academic }]),
    row("Reading", "General Training", [{ label: "Tests", count: c.reading.general }]),
    row("Listening", "Both", [{ label: "Tests", count: c.listening }]),
    row("Writing", "Academic", [
      { label: "Task 1 (Academic)", count: c.writing.t1Academic },
      { label: "Task 2", count: c.writing.t2 },
    ]),
    row("Writing", "General Training", [
      { label: "Task 1 (General Training)", count: c.writing.t1General },
      { label: "Task 2", count: c.writing.t2 },
    ]),
    row("Speaking", "Both", [
      { label: "Part 1 sets", count: c.speaking.p1 },
      { label: "Part 2 cards", count: c.speaking.p2 },
      { label: "Part 3 discussions", count: c.speaking.p3 },
    ]),
  ];
}

/** "Writing (Academic): 12 days left" lines for the warning at the top. */
export function lowStockSummary(rows: readonly StockRow[]): string[] {
  return rows.filter((r) => r.low).map((r) => `${r.module}${r.testType === "Both" ? "" : ` (${r.testType})`}: ${r.days} ${r.days === 1 ? "day" : "days"}`);
}
