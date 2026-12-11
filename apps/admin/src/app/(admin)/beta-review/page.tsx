import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, ExternalLink } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { formatMoney } from "@prepora/shared/api/billing";
import { type BetaReview, funnelRows, KIND_LABEL, PERIODS, percent, periodDays, REASON_LABEL } from "@/lib/beta-review";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Beta review" };

// M12-A2: the numbers for the weekly beta review on one page (admin_beta_review, admins only):
// the funnel, band accuracy with the thumbs-down answers, feedback notes, AI cost per student and
// per credit, revenue and refunds. Errors stay in Sentry (linked).

const SENTRY_ISSUES = "https://sentry.io/issues/?statsPeriod=7d&environment=production";
const usd = (n: number | null) => (n === null ? "—" : `$${n.toFixed(n < 1 ? 4 : 2)}`);
const date = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export default async function BetaReviewPage({ searchParams }: PageProps<"/beta-review">) {
  const days = periodDays((await searchParams).days);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_beta_review", { p_days: days });
  if (error || !data) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Beta review</h1>
        <p className="text-muted-foreground">{error?.code === "42501" ? "Only admins can see the beta review." : "The review couldn't be loaded just now."}</p>
      </div>
    );
  }
  const r = data as unknown as BetaReview;

  // Screenshots are private (feedback-screenshots): links valid for an hour.
  const paths = r.notes.flatMap((n) => (n.screenshot_path ? [n.screenshot_path] : []));
  const signed = paths.length ? ((await supabase.storage.from("feedback-screenshots").createSignedUrls(paths, 3600)).data ?? []) : [];
  const shot = new Map(signed.flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <ClipboardCheck className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div className="flex-1">
          <h1 className="text-h2">Beta review</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">Students only (staff accounts don&apos;t count). Times in IST.</p>
        </div>
        <nav aria-label="Period" className="flex flex-wrap gap-1">
          {PERIODS.map((p) => (
            <Link
              key={p.days}
              href={`/beta-review?days=${p.days}`}
              aria-current={p.days === days ? "page" : undefined}
              className={cn("rounded-full border px-3 py-1 text-sm", p.days === days ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}
            >
              {p.label}
            </Link>
          ))}
        </nav>
      </div>

      <section aria-labelledby="funnel" className="flex flex-col gap-4">
        <h2 id="funnel" className="text-h3">
          Funnel
        </h2>
        <p className="text-sm text-muted-foreground">Invites sent in the period, then the accounts made in the period and how far each got (at any time).</p>
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="beta-funnel">
          {funnelRows(r.funnel).map((s) => (
            <li key={s.key} className="rounded-2xl border border-border p-4">
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="text-2xl font-semibold tabular-nums">{s.count}</p>
              {s.ofPrevious !== null && <p className="text-xs text-muted-foreground tabular-nums">{s.ofPrevious}% of the step before</p>}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="accuracy" className="flex flex-col gap-4">
        <h2 id="accuracy" className="text-h3">
          Band accuracy
        </h2>
        {r.accuracy.length === 0 ? (
          <p className="text-muted-foreground">No answers to &ldquo;Was this band accurate?&rdquo; yet.</p>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-3" data-testid="beta-accuracy">
            {r.accuracy.map((a) => (
              <Stat key={a.kind} label={`${KIND_LABEL[a.kind]} (${a.up + a.down} answers)`} value={`${percent(a.up, a.up + a.down) ?? 0}% 👍`} />
            ))}
          </dl>
        )}
        {r.thumbs_down.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-sm">
              <caption className="sr-only">Thumbs-down answers, newest first</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="p-3 font-medium">When</th>
                  <th className="p-3 font-medium">Result</th>
                  <th className="p-3 font-medium">Band shown</th>
                  <th className="p-3 font-medium">Reason</th>
                  <th className="p-3 font-medium">Note</th>
                  <th className="p-3 font-medium">Student</th>
                </tr>
              </thead>
              <tbody>
                {r.thumbs_down.map((d) => (
                  <tr key={d.id} className="border-t border-border align-top">
                    <td className="p-3 whitespace-nowrap tabular-nums">{date(d.updated_at)}</td>
                    <td className="p-3">
                      {KIND_LABEL[d.kind]} <span className="font-mono text-xs text-muted-foreground">{d.target_id.slice(0, 8)}</span>
                    </td>
                    <td className="p-3 tabular-nums">{d.band_shown ?? "—"}</td>
                    <td className="p-3">{d.reason ? REASON_LABEL[d.reason] : "—"}</td>
                    <td className="p-3 max-w-md">{d.note ?? "—"}</td>
                    <td className="p-3">
                      <Link href={`/users/${d.user_id}`} className="underline underline-offset-4">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="notes" className="flex flex-col gap-4">
        <h2 id="notes" className="text-h3">
          Feedback notes
        </h2>
        {r.notes.length === 0 ? (
          <p className="text-muted-foreground">No notes from &ldquo;Send feedback&rdquo; in this period.</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="beta-notes">
            {r.notes.map((n) => (
              <li key={n.id} className="flex flex-col gap-1 rounded-2xl border border-border p-4">
                <p className="whitespace-pre-wrap">{n.note}</p>
                <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">{date(n.created_at)}</span>
                  {n.page && <span className="font-mono">{n.page}</span>}
                  {n.screenshot_path && shot.get(n.screenshot_path) && (
                    <a href={shot.get(n.screenshot_path)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                      Screenshot
                    </a>
                  )}
                  <Link href={`/users/${n.user_id}`} className="underline underline-offset-4">
                    Student
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ai-cost" className="flex flex-col gap-4">
        <h2 id="ai-cost" className="text-h3">
          AI cost
        </h2>
        <dl className="grid gap-3 sm:grid-cols-4" data-testid="beta-ai">
          <Stat label="AI cost" value={usd(r.ai.cost_usd)} />
          <Stat label={`Per active student (${r.ai.students})`} value={usd(r.ai.cost_per_student)} />
          <Stat label="Per credit (budget $0.01)" value={usd(r.ai.cost_per_credit)} />
          <Stat label="AI calls" value={r.ai.calls.toLocaleString("en-GB")} />
        </dl>
      </section>

      <section aria-labelledby="revenue" className="flex flex-col gap-4">
        <h2 id="revenue" className="text-h3">
          Revenue and refunds
        </h2>
        {r.revenue.length === 0 ? (
          <p className="text-muted-foreground">No payments or refunds in this period.</p>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2" data-testid="beta-revenue">
            {r.revenue.map((m) => (
              <div key={m.currency} className="contents">
                <Stat label={`Paid (${m.payments})`} value={formatMoney(m.paid_minor, m.currency)} />
                <Stat label={`Refunded (${m.refunds})`} value={formatMoney(m.refunded_minor, m.currency)} />
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-labelledby="errors" className="flex flex-col gap-2">
        <h2 id="errors" className="text-h3">
          Errors
        </h2>
        <p className="text-muted-foreground">
          Errors live in Sentry:{" "}
          <a href={SENTRY_ISSUES} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
            this week&apos;s production issues <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </p>
      </section>
    </div>
  );
}
