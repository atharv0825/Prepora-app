import { type DashboardStats, totalPractice } from "@prepora/shared/api/dashboard";
import { MODULE_STYLE } from "@/components/dashboard/module-style";
import { formatBand } from "@/lib/onboarding";

/**
 * Lifetime progress on the profile page, from get_my_dashboard (M8.6): every scored practice ever,
 * per module, with the latest band and the average of the last 5. Server component.
 */
export function LifetimeProgress({ stats }: { stats: DashboardStats | null }) {
  const total = stats ? totalPractice(stats.modules) : 0;

  return (
    <section aria-labelledby="lifetime-heading" className="pf-card">
      <div className="flex flex-col gap-1">
        <h2 id="lifetime-heading" className="text-h3">
          Lifetime progress
        </h2>
        <p className="text-sm text-muted-foreground">
          {stats ? `${total} scored ${total === 1 ? "practice" : "practices"} so far.` : "Your progress couldn't be loaded just now."}
        </p>
      </div>

      {stats && (
        // One row per module (it sits in a third of the page): icon, name and band, then the count.
        <ul className="flex flex-col gap-2">
          {stats.modules.map((m) => {
            const { label, icon: Icon, bg, onBg } = MODULE_STYLE[m.module];
            return (
              <li key={m.module} className="flex min-w-0 items-center gap-3 rounded-2xl border border-border px-3 py-2.5">
                <span className={`pf-dot ${bg} ${onBg}`}>
                  <Icon aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{label}</span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {m.latest_band === null
                      ? "No band yet"
                      : `Latest ${formatBand(m.latest_band)}${m.recent_band === null ? "" : ` · last 5 avg ${formatBand(m.recent_band)}`}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="text-lg font-medium tabular-nums">{m.count}</span> <span className="text-xs text-muted-foreground">done</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
