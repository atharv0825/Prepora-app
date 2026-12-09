import Link from "next/link";
import { cn } from "@prepora/ui/lib/utils";

/** Which list a content page shows: practice content (the default) or content made for mock tests. */
export type ContentTab = "practice" | "mock";

export function contentTab(value: string | string[] | undefined): ContentTab {
  return value === "mock" ? "mock" : "practice";
}

/**
 * Practice / Mock tests tabs for the Listening, Reading and Writing pages (links, so each tab has
 * its own URL: /listening?tab=mock). Mock content is made only for mock tests: students never see
 * it in practice, and the Mock tests page builds mock tests from it.
 */
export function ContentTabs({ base, tab, counts }: { base: string; tab: ContentTab; counts: Record<ContentTab, number> }) {
  const tabs: { key: ContentTab; label: string; href: string }[] = [
    { key: "practice", label: "Practice", href: base },
    { key: "mock", label: "Mock tests", href: `${base}?tab=mock` },
  ];
  return (
    <nav aria-label="Practice or mock tests" className="flex gap-2" data-testid="content-tabs">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={tab === t.key ? "page" : undefined}
          className={cn(
            "rounded-full border px-4 py-2 text-sm",
            tab === t.key ? "border-foreground bg-foreground text-background" : "border-border hover:bg-secondary/40",
          )}
        >
          {t.label} <span className="tabular-nums opacity-70">{counts[t.key]}</span>
        </Link>
      ))}
    </nav>
  );
}
