import type { DashboardModuleKey } from "@prepora/shared/api/dashboard";
import { Lightbulb } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { MODULE_STYLE } from "@/components/dashboard/module-style";
import mo from "@/components/dashboard/motion.module.css";
import { testTypeLabel } from "@/lib/dashboard";
import { formatBand } from "@/lib/onboarding";
import { randomTip } from "@/lib/section-tips";
import { getAccount, getMyDashboard } from "@/lib/supabase/session";

// A section's history in three columns (Reading, Listening, Writing, Speaking pages): the list; a
// card like the dashboard's "Your goal": the section's band (average of the last 5) with a bar out
// of 9, the latest one, and how many are done; and a random tip for the section. Stacks on smaller
// screens. Server components (get_my_dashboard, cached per request).

const UNITS: Record<DashboardModuleKey, [string, string]> = {
  reading: ["test", "tests"],
  listening: ["test", "tests"],
  writing: ["answer", "answers"],
  speaking: ["part", "parts"],
};

export function HistoryWithBand({ module, children }: { module: DashboardModuleKey; children: React.ReactNode }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {/* Same height side by side: the cards set the height (about 3 rows of history) and the list scrolls. */}
      <div className="relative flex min-h-0 min-w-0 flex-col md:col-span-2 lg:col-span-1 lg:[&>ul]:absolute lg:[&>ul]:inset-0 lg:[&>ul]:max-h-none!">{children}</div>
      <SectionBandCard module={module} />
      <SectionTipCard module={module} />
    </div>
  );
}

export async function SectionBandCard({ module }: { module: DashboardModuleKey }) {
  const [account, stats] = await Promise.all([getAccount(), getMyDashboard()]);
  const m = stats?.modules.find((x) => x.module === module);
  const { label, icon: Icon, bg, onBg, ring } = MODULE_STYLE[module];
  const band = m?.recent_band ?? null;
  const count = m?.count ?? 0;
  const testType = testTypeLabel(account?.profile?.test_type);

  return (
    <section
      aria-labelledby={`${module}-band-heading`}
      className="flex flex-col gap-5 rounded-3xl bg-card p-5 text-card-foreground shadow-xs sm:p-6"
      data-testid="section-band"
    >
      <div className="flex items-center gap-3">
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-full ring-4", bg, onBg, ring)}>
          <Icon className="size-5" aria-hidden />
        </span>
        <h2 id={`${module}-band-heading`} className="text-base leading-snug font-medium">
          Your {label} band
        </h2>
      </div>
      <p className="flex items-start gap-2">
        <span className="text-5xl leading-none font-light tracking-tight tabular-nums">{band !== null ? formatBand(band) : "—"}</span>
        <span className="pt-1 text-sm text-muted-foreground">
          {band !== null ? "current band" : "no band yet"}
          {m?.latest_band != null && (
            <span className="block text-xs">
              Latest: <span className="font-medium text-foreground">{formatBand(m.latest_band)}</span>
            </span>
          )}
        </span>
      </p>
      {/* The band out of 9, the same bar as the dashboard's goal card (without a target). */}
      <div className="flex flex-col gap-1.5">
        <div
          role="meter"
          aria-label={`${label} band out of 9`}
          aria-valuemin={0}
          aria-valuemax={9}
          aria-valuenow={band ?? 0}
          aria-valuetext={band !== null ? `${formatBand(band)} of 9` : "No band yet"}
          className="relative h-3 rounded-full bg-muted p-0.5 shadow-[inset_0_2px_3px_rgb(8_34_43/0.15)]"
        >
          {band !== null && (
            <div
              className={cn("h-full rounded-full bg-gradient-to-b from-[#62d7a5] via-brand-primary to-brand-logo shadow-[inset_0_1px_0_rgb(255_255_255/0.55)]", mo.growX)}
              style={{ width: `${(Math.min(band, 9) / 9) * 100}%` }}
            />
          )}
        </div>
        <p className="flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>0</span>
          <span>9</span>
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{count}</span> {count === 1 ? UNITS[module][0] : UNITS[module][1]} scored
          {band !== null && count > 1 ? ` · average of the last ${Math.min(count, 5)}` : ""}
        </p>
        {testType && <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{testType}</span>}
      </div>
    </section>
  );
}

/** A random tip for the section (a new one on each visit). */
export function SectionTipCard({ module }: { module: DashboardModuleKey }) {
  const { label } = MODULE_STYLE[module];
  return (
    <section aria-labelledby={`${module}-tip-heading`} className="flex flex-col gap-4 rounded-3xl bg-card p-5 text-card-foreground shadow-xs sm:p-6" data-testid="section-tip">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800 ring-4 ring-amber-100/60">
          <Lightbulb className="size-5" aria-hidden />
        </span>
        <h2 id={`${module}-tip-heading`} className="text-base leading-snug font-medium">
          {label} tip
        </h2>
      </div>
      <p className="text-lg leading-relaxed text-pretty">{randomTip(module)}</p>
    </section>
  );
}
