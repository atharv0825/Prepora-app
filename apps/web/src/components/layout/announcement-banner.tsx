import { Info, TriangleAlert } from "lucide-react";
import type { AppConfig } from "@prepora/shared/api/app-config";

/** M11-A1: the announcement banner admins set in Config, above the app's header. */
export function AnnouncementBanner({ banner }: { banner: AppConfig["banner"] }) {
  if (!banner) return null;
  const warning = banner.tone === "warning";
  const Icon = warning ? TriangleAlert : Info;
  return (
    <div
      role="status"
      className={warning ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100" : "bg-secondary text-secondary-foreground"}
      data-testid="announcement-banner"
    >
      <p className="container-page flex min-h-10 items-center justify-center gap-2 py-2 text-center text-sm">
        <Icon className="size-4 shrink-0" aria-hidden />
        <span>{banner.text}</span>
      </p>
    </div>
  );
}
