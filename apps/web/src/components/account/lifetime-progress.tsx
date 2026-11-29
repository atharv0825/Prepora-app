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
        <ul className="pf-modules">
          {stats.modules.map((m) => {
            const { label, icon: Icon, bg, onBg } = MODULE_STYLE[m.module];
            return (
              <li key={m.module} className="pf-module">
                <p className="flex items-center gap-2 font-medium">
                  <span className={`pf-dot ${bg} ${onBg}`}>
                    <Icon aria-hidden />
                  </span>
                  {label}
                </p>
                <p>
                  <span className="text-h3 tabular-nums">{m.count}</span> <span className="text-sm text-muted-foreground">done</span>
                </p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {m.latest_band === null
                    ? "No band yet"
                    : `Latest band ${formatBand(m.latest_band)}${m.recent_band === null ? "" : ` · last 5 avg ${formatBand(m.recent_band)}`}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
