// M12-B5: the rules of the daily money check, kept apart from the function so they can be tested.

/** The pricing budget: what one credit may cost us in AI. */
export const MAX_COST_PER_CREDIT_USD = 0.01;

export type DailyReport = {
  day: string;
  ai_cost_usd: number;
  ai_calls: number;
  credits_spent: number;
  revenue_minor: Record<string, number>;
  stuck_payment_events: number;
  stuck_payment_event_ids: string[];
  ai_daily_cost_limit_usd: number;
  deepseek_balance_warn_usd: number;
};

/** Yesterday's date in India (UTC+5:30), as YYYY-MM-DD. */
export function indiaYesterday(now: Date): string {
  const india = new Date(now.getTime() + 5.5 * 3600_000);
  india.setUTCDate(india.getUTCDate() - 1);
  return india.toISOString().slice(0, 10);
}

/** A ?day= override for re-running a day by hand; null when absent or not a date. */
export function checkDay(value: string | null): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/** What's off, in plain words; empty when all is well. */
export function problems(r: DailyReport, deepseekBalanceUsd: number | null): string[] {
  const out: string[] = [];
  const cost = Number(r.ai_cost_usd);
  const credits = Number(r.credits_spent);
  if (credits > 0 && cost / credits > MAX_COST_PER_CREDIT_USD) {
    out.push(`AI cost per credit $${(cost / credits).toFixed(4)} is over the $${MAX_COST_PER_CREDIT_USD} budget`);
  }
  if (cost > Number(r.ai_daily_cost_limit_usd)) {
    out.push(`AI cost $${cost.toFixed(2)} is over the daily limit of $${Number(r.ai_daily_cost_limit_usd).toFixed(2)}`);
  }
  if (deepseekBalanceUsd !== null && deepseekBalanceUsd < Number(r.deepseek_balance_warn_usd)) {
    out.push(`DeepSeek balance is $${deepseekBalanceUsd.toFixed(2)}, under $${Number(r.deepseek_balance_warn_usd).toFixed(2)}: top it up`);
  }
  if (r.stuck_payment_events > 0) {
    out.push(
      `${r.stuck_payment_events} payment webhook(s) unprocessed for over an hour (${r.stuck_payment_event_ids.join(", ")}): a payment may be missing its credits`,
    );
  }
  return out;
}
