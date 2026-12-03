import type { Metadata } from "next";
import { CircleAlert, Coins } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { COST_BUDGET_PER_CREDIT, type CostRow, overBudget, usd, weekActions, weekLabel, weekTotals } from "@/lib/ai-costs";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AI costs" };

// M11-B5: the weekly AI cost report. What AI calls really cost (ai_usage) against the credits they
// kept, per week and per action, compared with the budget of $0.01 of AI cost per credit.
// Admins only (admin_ai_cost_report checks is_admin()).

const WEEKS = 8;

function Budget({ perCredit }: { perCredit: number | null }) {
  if (perCredit === null) return <Badge variant="secondary">No credits</Badge>;
  return overBudget(perCredit) ? <Badge variant="destructive">Over budget</Badge> : <Badge variant="secondary">Within budget</Badge>;
}

export default async function AiCostsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_ai_cost_report", { p_weeks: WEEKS });
  if (error) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">AI costs</h1>
        <p className="text-muted-foreground">{error.code === "42501" ? "Only admins can see AI costs." : "The report couldn't be loaded just now."}</p>
      </div>
    );
  }
  const rows = (data ?? []).map((r) => ({ ...r, cost_usd: Number(r.cost_usd), cost_per_credit: r.cost_per_credit === null ? null : Number(r.cost_per_credit) })) as CostRow[];
  const weeks = weekTotals(rows);
  const latest = weeks[0];
  const actions = latest ? weekActions(rows, latest.week) : [];
  const overActions = actions.filter((a) => overBudget(a.cost_per_credit));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <Coins className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">AI costs</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            What AI calls really cost against the credits they kept, week by week (Monday to Sunday, UTC). The budget is{" "}
            {usd(COST_BUDGET_PER_CREDIT)} of AI cost per credit. Refunded calls keep 0 credits but still cost.
          </p>
        </div>
      </div>

      {!latest ? (
        <p className="text-muted-foreground">No AI calls in the last {WEEKS} weeks.</p>
      ) : (
        <>
          <section aria-labelledby="this-week" className="flex flex-col gap-4">
            <h2 id="this-week" className="text-h3">
              {weekLabel(latest.week)}
            </h2>
            <dl className="grid gap-3 sm:grid-cols-4" data-testid="cost-summary">
              {[
                ["AI cost", usd(latest.cost)],
                ["Credits kept", latest.credits.toLocaleString("en-GB")],
                ["Cost per credit", latest.perCredit === null ? "—" : usd(latest.perCredit)],
                ["Calls (failed)", `${latest.calls} (${latest.failed})`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl border border-border p-4">
                  <dt className="text-sm text-muted-foreground">{k}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {overActions.length > 0 && (
              <div role="alert" className="flex gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm" data-testid="cost-warning">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                <p>
                  Over {usd(COST_BUDGET_PER_CREDIT)} a credit this week: {overActions.map((a) => `${a.action_key} (${usd(a.cost_per_credit!)})`).join(", ")}. Raise
                  their credit cost on the Plans page, or find out why they cost more.
                </p>
              </div>
            )}
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 text-right font-medium">Calls</th>
                    <th className="px-4 py-3 text-right font-medium">Failed</th>
                    <th className="px-4 py-3 text-right font-medium">Credits kept</th>
                    <th className="px-4 py-3 text-right font-medium">AI cost</th>
                    <th className="px-4 py-3 text-right font-medium">Per credit</th>
                    <th className="px-4 py-3 font-medium">Budget</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {actions.map((a) => (
                    <tr key={a.action_key} data-testid="cost-row">
                      <td className="px-4 py-3 font-medium">
                        {a.action_key}
                        {a.estimated && <span className="block text-xs font-normal text-muted-foreground">Estimated from session length</span>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.calls}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.failed}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.credits}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{usd(a.cost_usd)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.cost_per_credit === null ? "—" : usd(a.cost_per_credit)}</td>
                      <td className="px-4 py-3">
                        <Budget perCredit={a.cost_per_credit} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="by-week" className="flex flex-col gap-4">
            <h2 id="by-week" className="text-h3">
              Last {WEEKS} weeks
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Week</th>
                    <th className="px-4 py-3 text-right font-medium">Calls</th>
                    <th className="px-4 py-3 text-right font-medium">Credits kept</th>
                    <th className="px-4 py-3 text-right font-medium">AI cost</th>
                    <th className="px-4 py-3 text-right font-medium">Per credit</th>
                    <th className="px-4 py-3 font-medium">Budget</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {weeks.map((w) => (
                    <tr key={w.week} data-testid="week-row">
                      <td className="px-4 py-3 font-medium">{weekLabel(w.week)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{w.calls}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{w.credits}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{usd(w.cost)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{w.perCredit === null ? "—" : usd(w.perCredit)}</td>
                      <td className="px-4 py-3">
                        <Budget perCredit={w.perCredit} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
