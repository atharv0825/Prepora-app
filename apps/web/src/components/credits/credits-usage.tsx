import Link from "next/link";
import { type LiveVoiceUsage } from "@prepora/shared/api/examiner-live";
import { type MockWeek } from "@prepora/shared/api/mock-test";
import { Coins } from "lucide-react";
import type { CreditBalance } from "@prepora/shared/api/credits";
import { spendableToday } from "@prepora/shared/api/credits";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { cn } from "@prepora/ui/lib/utils";
import {
  type HistoryRow,
  allowanceMeters,
  creditsText,
  expiryText,
  formatDate,
  formatDateTime,
  meterPercent,
  signedCredits,
  sourceLabels,
} from "@/lib/credits";
import { planLabel } from "@/lib/dashboard";
import { routes } from "@/lib/routes";

// "Credits & usage" (M3-F1): balance, buckets with expiry, allowance meters, history from the
// ledger. Server components: the page loads everything in one request.

const cardClass = "cu-card flex flex-col gap-5 rounded-3xl border border-border bg-card/40 p-6 backdrop-blur-md";

export function BalanceCard({ credits }: { credits: CreditBalance }) {
  const today = spendableToday(credits);
  return (
    <section aria-labelledby="balance-heading" className={cardClass}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="balance-heading" className="text-eyebrow text-muted-foreground">
          Balance
        </h2>
        <Badge variant="outline">{planLabel(credits.plan)} plan</Badge>
      </div>
      <p className="flex items-baseline gap-2">
        <span className="text-h1 tabular-nums">{credits.balance}</span>
        <span className="text-muted-foreground">{credits.balance === 1 ? "credit" : "credits"}</span>
      </p>
      <Meter
        label="Used today"
        used={credits.spent_today}
        limit={credits.daily_cap}
        caption={`${credits.spent_today} of ${credits.daily_cap} daily credits used · ${today} left today`}
        shown={`${today} left`}
      />
      <p className="text-sm text-muted-foreground">Resets at midnight UTC.</p>
      <div className="flex flex-wrap gap-2">
        <Link href={routes.topUp} className={buttonVariants({ size: "sm" })}>
          Top up credits
        </Link>
        <Link href={routes.upgrade} className={buttonVariants({ size: "sm", variant: "outline" })}>
          See plans
        </Link>
      </div>
    </section>
  );
}

export function BucketList({ credits, timeZone }: { credits: CreditBalance; timeZone: string | null }) {
  return (
    <section aria-labelledby="buckets-heading" className={cardClass}>
      <h2 id="buckets-heading" className="text-eyebrow text-muted-foreground">
        Your credits
      </h2>
      {credits.buckets.length === 0 ? (
        <p className="text-muted-foreground">No credits right now.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {credits.buckets.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-col">
                <span className="font-medium">{sourceLabels[b.source]}</span>
                <span className="text-sm text-muted-foreground">{expiryText(b.expires_at, timeZone)}</span>
              </div>
              <span className="tabular-nums">
                <span className="font-medium">{b.remaining}</span>
                <span className="text-muted-foreground"> of {b.granted}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * `live`: the Platinum voice examiner's minutes this month (get_my_live_voice), shown as one more
 * meter; `extraMinutes` (paid with credits once those are used) are shown under it.
 */
export function AllowanceList({
  credits,
  live = null,
  extraMinutes = 0,
  mockWeek = null,
}: {
  credits: CreditBalance;
  live?: LiveVoiceUsage | null;
  extraMinutes?: number;
  /** Full mock tests this week (they're limited per week, not per month). */
  mockWeek?: MockWeek | null;
}) {
  const since = formatDate(new Date(`${credits.period_start}T00:00:00Z`), "UTC");
  return (
    <section aria-labelledby="allowances-heading" className={cardClass}>
      <div className="flex flex-col gap-1">
        <h2 id="allowances-heading" className="text-eyebrow text-muted-foreground">
          This month&apos;s tests
        </h2>
        <p className="text-sm text-muted-foreground">Since {since}</p>
      </div>
      <ul className="cu-allowances flex flex-col gap-4">
        {allowanceMeters(credits).map((a) => (
          <li key={a.type}>
            {a.included && a.type === "mock_tests" && mockWeek ? (
              // Mock tests are counted per week (get_my_mock_week), not per month.
              <Meter label={a.title} used={mockWeek.used} limit={mockWeek.limit} caption={`${mockWeek.used} of ${mockWeek.limit} this week`} />
            ) : a.included ? (
              <Meter label={a.title} used={a.used} limit={a.limit} caption={`${a.used} of ${a.limit} used`} />
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{a.title}</span>
                <span className="text-sm text-muted-foreground">Not in your plan</span>
              </div>
            )}
          </li>
        ))}
        {live && live.limit_minutes > 0 && (
          <li data-testid="live-minutes-meter">
            <Meter
              label="Live voice examiner"
              used={Math.ceil(live.used_seconds / 60)}
              limit={live.limit_minutes}
              caption={`${Math.min(live.limit_minutes, Math.ceil(live.used_seconds / 60))} of ${live.limit_minutes} minutes used`}
              shown={`${Math.min(live.limit_minutes, Math.ceil(live.used_seconds / 60))} of ${live.limit_minutes} min`}
            />
          </li>
        )}
        {live && extraMinutes > 0 && (
          <li className="flex items-center justify-between gap-3 text-sm" data-testid="live-extra-minutes">
            <span className="font-medium">Extra live minutes</span>
            <span className="text-muted-foreground tabular-nums">{extraMinutes} min</span>
          </li>
        )}
      </ul>
    </section>
  );
}

/** caption: read out by screen readers; shown: a shorter text on screen (default: the caption). */
function Meter({ label, used, limit, caption, shown }: { label: string; used: number; limit: number; caption: string; shown?: string }) {
  const pct = meterPercent(used, limit);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">{shown ?? caption}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={caption}
        className="h-2 overflow-hidden rounded-full bg-secondary"
      >
        <div className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function HistoryList({ rows, timeZone }: { rows: HistoryRow[]; timeZone: string | null }) {
  return (
    <section aria-labelledby="history-heading" className={cardClass}>
      <h2 id="history-heading" className="text-eyebrow text-muted-foreground">
        History
      </h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">Nothing yet.</p>
      ) : (
        // Focusable so it can be scrolled with the keyboard.
        <div className="cu-scroll" tabIndex={0} role="group" aria-label="History entries">
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col">
                  <span className="font-medium">{r.label}</span>
                  <span className="text-sm text-muted-foreground">
                    <time dateTime={r.createdAt}>{formatDateTime(new Date(r.createdAt), timeZone)}</time>
                  </span>
                </div>
                <span
                  className={cn("font-medium tabular-nums", r.delta > 0 ? "text-accent-green" : "text-foreground")}
                  aria-label={`${r.delta > 0 ? "plus" : "minus"} ${creditsText(Math.abs(r.delta))}`}
                >
                  {signedCredits(r.delta)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function CreditsUnavailable() {
  return (
    <section className={cn(cardClass, "items-start")}>
      <span className="grid size-10 place-items-center rounded-full bg-secondary text-secondary-foreground">
        <Coins className="size-5" aria-hidden />
      </span>
      <p className="font-medium">We couldn&apos;t load your credits.</p>
      <p className="text-sm text-muted-foreground">Refresh the page to try again.</p>
    </section>
  );
}
