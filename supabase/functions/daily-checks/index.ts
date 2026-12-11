// POST /functions/v1/daily-checks (M12-B5). Called once a day by pg_cron through pg_net
// (20270119090000_daily_ops_checks.sql), not by students. Reads yesterday's numbers (India time)
// from daily_ops_report() and the DeepSeek balance, and sends one Sentry message listing anything
// off: AI cost per credit over budget, the day's AI cost over the limit, a low DeepSeek balance,
// or payment webhooks still unprocessed after an hour. ?day=YYYY-MM-DD re-checks another day.
//
// Protected by the same cron secret as cleanup-speaking-audio (x-cleanup-secret must equal
// SPEAKING_AUDIO_CLEANUP_SECRET), so the existing Vault secrets are enough.

import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { sameSecret } from "../_shared/cleanup.ts";
import { captureMessage } from "../_shared/sentry.ts";
import { checkDay, type DailyReport, indiaYesterday, problems } from "../_shared/daily_checks.ts";

async function deepseekBalanceUsd(): Promise<number | null> {
  const key = Deno.env.get("DEEPSEEK_API_KEY");
  if (!key) return null;
  try {
    const res = await fetch("https://api.deepseek.com/user/balance", {
      headers: { authorization: `Bearer ${key}`, accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { balance_infos?: { currency: string; total_balance: string }[] };
    const usd = body.balance_infos?.find((b) => b.currency === "USD");
    return usd ? Number(usd.total_balance) : null;
  } catch {
    return null;
  }
}

Deno.serve(createHandler({ name: "daily-checks", auth: "none" }, async ({ req, admin }) => {
  if (!sameSecret(req.headers.get("x-cleanup-secret"), Deno.env.get("SPEAKING_AUDIO_CLEANUP_SECRET"))) {
    throw errors.unauthorized("Not allowed.");
  }
  const day = checkDay(new URL(req.url).searchParams.get("day")) ?? indiaYesterday(new Date());
  const { data, error } = await admin().rpc("daily_ops_report", { p_day: day });
  if (error) throw error;
  const report = data as unknown as DailyReport;
  const balance = await deepseekBalanceUsd();
  const found = problems(report, balance);

  console.log(
    `[daily-checks] ${day}: ai $${report.ai_cost_usd} over ${report.ai_calls} calls, ${report.credits_spent} credits, ${found.length} problem(s)`,
  );
  if (found.length) {
    await captureMessage(`Daily check ${day}: ${found.join("; ")}`, {
      fn: "daily-checks",
      level: report.stuck_payment_events > 0 ? "error" : "warning",
      extra: { ...report, deepseek_balance_usd: balance },
    });
  }
  return { day, ...report, deepseek_balance_usd: balance, problems: found };
}));
