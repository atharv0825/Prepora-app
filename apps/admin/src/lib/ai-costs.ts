// M11-B5: the weekly AI cost report, from admin_ai_cost_report (one row per week and action).
// Pure helpers, unit-tested in ai-costs.test.ts.

export const COST_BUDGET_PER_CREDIT = 0.01; // public.ai_cost_budget_per_credit()

export type CostRow = {
  week_start: string;
  action_key: string;
  calls: number;
  failed: number;
  credits: number;
  cost_usd: number;
  cost_per_credit: number | null;
  estimated: boolean;
};

export type WeekTotal = {
  week: string;
  calls: number;
  failed: number;
  credits: number;
  cost: number;
  /** null when no credits were kept that week. */
  perCredit: number | null;
  overBudget: boolean;
  estimated: boolean;
};

export const overBudget = (perCredit: number | null) => perCredit !== null && perCredit > COST_BUDGET_PER_CREDIT;

/** One total per week, newest first. */
export function weekTotals(rows: readonly CostRow[]): WeekTotal[] {
  const byWeek = new Map<string, WeekTotal>();
  for (const r of rows) {
    const t = byWeek.get(r.week_start) ?? { week: r.week_start, calls: 0, failed: 0, credits: 0, cost: 0, perCredit: null, overBudget: false, estimated: false };
    t.calls += r.calls;
    t.failed += r.failed;
    t.credits += r.credits;
    t.cost += Number(r.cost_usd);
    t.estimated ||= r.estimated;
    byWeek.set(r.week_start, t);
  }
  return [...byWeek.values()]
    .map((t) => {
      const perCredit = t.credits > 0 ? t.cost / t.credits : null;
      return { ...t, perCredit, overBudget: overBudget(perCredit) };
    })
    .sort((a, b) => b.week.localeCompare(a.week));
}

/** A week's actions, most expensive first. */
export function weekActions(rows: readonly CostRow[], week: string): CostRow[] {
  return rows.filter((r) => r.week_start === week).sort((a, b) => Number(b.cost_usd) - Number(a.cost_usd));
}

/** "$0.0084" for amounts under 10 cents, else "$1.23". */
export const usd = (n: number) => (Math.abs(n) < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

/** "30 Nov – 6 Dec 2026" for an ISO week starting on Monday. */
export function weekLabel(start: string): string {
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(from.getTime() + 6 * 86_400_000);
  const d = (x: Date, year: boolean) =>
    x.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  return `${d(from, false)} – ${d(to, true)}`;
}
