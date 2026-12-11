// Local helper, like the other tests here: no jsr imports, so deno.lock stays as it is.
const assertEquals = (actual: unknown, expected: unknown) => {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`expected ${e}, got ${a}`);
};
import { checkDay, type DailyReport, indiaYesterday, problems } from "./daily_checks.ts";

const ok: DailyReport = {
  day: "2026-12-10",
  ai_cost_usd: 1,
  ai_calls: 300,
  credits_spent: 400,
  revenue_minor: { INR: 49900 },
  stuck_payment_events: 0,
  stuck_payment_event_ids: [],
  ai_daily_cost_limit_usd: 5,
  deepseek_balance_warn_usd: 5,
};

Deno.test("india yesterday crosses midnight in IST, not UTC", () => {
  assertEquals(indiaYesterday(new Date("2026-12-11T02:30:00Z")), "2026-12-10"); // 08:00 IST on the 11th
  assertEquals(indiaYesterday(new Date("2026-12-10T19:00:00Z")), "2026-12-10"); // 00:30 IST on the 11th
});

Deno.test("day override only takes a date", () => {
  assertEquals(checkDay("2026-12-01"), "2026-12-01");
  assertEquals(checkDay("yesterday"), null);
  assertEquals(checkDay(null), null);
});

Deno.test("a normal day has no problems", () => {
  assertEquals(problems(ok, 20), []);
});

Deno.test("each rule reports", () => {
  assertEquals(problems({ ...ok, ai_cost_usd: 5 }, null).length, 1); // $0.0125 per credit
  assertEquals(problems({ ...ok, ai_cost_usd: 6, credits_spent: 1000 }, null).length, 1); // over the $5 day limit
  assertEquals(problems(ok, 2).length, 1); // low balance
  assertEquals(problems({ ...ok, stuck_payment_events: 1, stuck_payment_event_ids: ["evt_1"] }, null).length, 1);
  assertEquals(problems({ ...ok, credits_spent: 0, ai_cost_usd: 0.5 }, null), []); // no credits: no ratio
});
