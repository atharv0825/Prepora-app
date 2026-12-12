import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { z } from "zod";
import { conversionRate, DashboardMetrics } from "@prepora/shared/api/app-config";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { dashboard, sectionModules } from "@/lib/nav";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

// M11-A1: the business at a glance, from admin_dashboard_metrics (admins only): sign-ups by country,
// active students (did a scored practice), paid conversions, MRR and money in this month per
// currency, AI cost this month, the waitlist. Every number comes from the database; nothing is made up.

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
const perCurrency = (m: Record<string, number>) => {
  const parts = Object.entries(m).map(([c, v]) => money(v, c));
  return parts.length ? parts.join(" · ") : "—";
};
const countryName = (code: string | null) => {
  if (!code) return "Unknown";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-heading text-3xl font-light tracking-tight tabular-nums">{value}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

// M12-B4 (c): the Free plan's limits (admin_storage_usage). Warns from 70 %.
const StorageUsage = z.object({
  db_bytes: z.number(),
  db_limit_bytes: z.number(),
  storage_bytes: z.number(),
  storage_limit_bytes: z.number(),
});
const WARN_AT = 0.7;
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString("en-IN", { maximumFractionDigits: bytes < 100 * 1024 * 1024 ? 1 : 0 })} MB`;

function UsageKpi({ label, used, limit, testId }: { label: string; used: number; limit: number; testId: string }) {
  const share = limit > 0 ? used / limit : 0;
  const warn = share >= WARN_AT;
  return (
    <Card size="sm" data-testid={testId} data-warn={warn || undefined} className={warn ? "ring-2 ring-destructive" : undefined}>
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-heading text-3xl font-light tracking-tight tabular-nums">{Math.round(share * 100)}%</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className={warn ? "h-full bg-destructive" : "h-full bg-primary"} style={{ width: `${Math.min(100, share * 100)}%` }} />
        </div>
        <p className={warn ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
          {mb(used)} of {mb(limit)}
          {warn ? " · nearly full: time to move to Supabase Pro" : ""}
        </p>
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const [{ data, error }, usageResult] = await Promise.all([supabase.rpc("admin_dashboard_metrics"), supabase.rpc("admin_storage_usage", {})]);
  const usage = usageResult.error ? null : StorageUsage.safeParse(usageResult.data).data ?? null;
  const parsed = error ? null : DashboardMetrics.safeParse(data);
  const m = parsed?.success ? parsed.data : null;
  if (error) console.error("admin_dashboard_metrics failed", error.code);

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-h2">Dashboard</h1>
        <p className="mt-1 text-muted-foreground">{dashboard.summary}</p>
      </div>

      {!m ? (
        <p className="text-muted-foreground" data-testid="dashboard-error">
          {error?.code === "42501" ? "Only admins can see the business numbers." : "The numbers couldn't be loaded just now."}
        </p>
      ) : (
        <>
          <section aria-label="Key numbers" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="dashboard-kpis">
            <Kpi label="Students" value={m.users.total.toLocaleString("en-IN")} note={`+${m.users.today} today · +${m.users.last_7_days} this week`} />
            <Kpi label="Active (practised)" value={String(m.active.last_7_days)} note={`${m.active.today} today · ${m.active.last_30_days} in 30 days`} />
            <Kpi
              label="Paying now"
              value={String(m.conversions.paying_now)}
              note={`${conversionRate(m.conversions.paying_now, m.users.total)}% of students · ${m.conversions.last_30_days} new in 30 days`}
            />
            <Kpi label="AI cost this month" value={`$${m.ai_this_month.cost_usd.toFixed(2)}`} note={`${m.ai_this_month.calls} calls · ${m.ai_this_month.credits} credits kept`} />
            <Kpi label="MRR (monthly plans)" value={perCurrency(m.mrr)} />
            <Kpi label="Money in this month" value={perCurrency(m.revenue_this_month)} note="All purchases, refunds taken off" />
            <Kpi label="Waitlist" value={String(m.waitlist.waiting)} note={`waiting · ${m.waitlist.total} in total`} />
            <Kpi label="Plans" value={`${m.plans.gold ?? 0} Gold · ${m.plans.platinum ?? 0} Plat.`} note={`${m.plans.free ?? 0} on Free`} />
          </section>

          {usage && (
            <section aria-label="Supabase Free plan usage" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="dashboard-usage">
              <UsageKpi label="Database (Free plan)" used={usage.db_bytes} limit={usage.db_limit_bytes} testId="usage-db" />
              <UsageKpi label="Files: recordings, images (Free plan)" used={usage.storage_bytes} limit={usage.storage_limit_bytes} testId="usage-storage" />
            </section>
          )}

          <section className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <Card>
              <CardHeader>
                <CardTitle>Sign-ups by country</CardTitle>
                <CardDescription>The last 30 days ({m.users.last_30_days} in all).</CardDescription>
              </CardHeader>
              <CardContent>
                {m.signups_by_country.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No sign-ups in the last 30 days.</p>
                ) : (
                  <ul className="flex flex-col gap-2" data-testid="signups-by-country">
                    {m.signups_by_country.map((c) => (
                      <li key={c.country ?? "unknown"} className="flex items-center gap-3 text-sm">
                        <span className="w-36 truncate">{countryName(c.country)}</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${(c.count / m.signups_by_country[0]!.count) * 100}%` }} />
                        </span>
                        <span className="w-10 text-right tabular-nums">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Admin panel</CardTitle>
                <CardDescription>Everything you can manage here.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="grid divide-y divide-border sm:grid-cols-2 sm:gap-x-6 sm:divide-y-0">
                  {sectionModules.map(({ slug, label, icon: Icon, summary }) => (
                    <li key={slug}>
                      <Link href={`/${slug}`} className="group flex items-center gap-3 py-2.5">
                        <Icon className="size-4 shrink-0 text-brand-sea" strokeWidth={1.5} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium group-hover:underline">{label}</span>
                          <span className="block truncate text-xs text-muted-foreground">{summary}</span>
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
