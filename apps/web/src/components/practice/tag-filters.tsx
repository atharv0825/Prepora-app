import { DIFFICULTIES, type Difficulty, difficultyLabels, topicsOf } from "@prepora/shared/api/content-tags";
import { Dropdown } from "@/components/ui/dropdown";

// Difficulty and topic filters for every practice list (2026-12): ?level=hard&topic=Environment.
// Server component: the dropdowns navigate, so each option's link is built here, keeping the
// page's other filters (e.g. ?type=academic) and the other dropdown's choice.

export type TagFilter = { level: Difficulty | "all"; topic: string };

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** ?level= and ?topic= read safely: unknown values mean "all". */
export function readTagFilter(params: Params, items: readonly { topic: string | null }[]): TagFilter {
  const level = one(params.level);
  const topic = one(params.topic);
  return {
    level: DIFFICULTIES.includes(level as Difficulty) ? (level as Difficulty) : "all",
    topic: topic && topicsOf(items).includes(topic) ? topic : "all",
  };
}

/** The page's URL with one filter changed ("all" removes it). */
export function filterHref(base: string, params: Params, key: string, value: string): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const s = one(v);
    if (s && k !== key) q.set(k, s);
  }
  if (value !== "all") q.set(key, value);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

export function TagFilters({ base, params, items, value }: { base: string; params: Params; items: readonly { topic: string | null }[]; value: TagFilter }) {
  const levels = [{ value: "all", label: "All levels" }, ...DIFFICULTIES.map((d) => ({ value: d, label: difficultyLabels[d] }))];
  const topics = [{ value: "all", label: "All topics" }, ...topicsOf(items).map((t) => ({ value: t, label: t }))];
  return (
    <>
      <Dropdown label="Difficulty" options={levels} value={value.level} hrefs={Object.fromEntries(levels.map((o) => [o.value, filterHref(base, params, "level", o.value)]))} />
      {topics.length > 1 && (
        <Dropdown label="Topic" options={topics} value={value.topic} hrefs={Object.fromEntries(topics.map((o) => [o.value, filterHref(base, params, "topic", o.value)]))} />
      )}
    </>
  );
}

/** "Academic · Hard · Environment" on a card (the topic when there is one). */
export function withLevel(kind: string, difficulty: Difficulty, topic?: string | null): string {
  return [kind, difficultyLabels[difficulty], topic].filter(Boolean).join(" · ");
}

/** Academic / General Training / All links that keep ?level= and ?topic= (type=all stays: no type means the student's own). */
export function typeHrefs(base: string, params: Params): Record<"academic" | "general" | "all", string> {
  const href = (t: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      const s = one(v);
      if (s && k !== "type") q.set(k, s);
    }
    q.set("type", t);
    return `${base}?${q.toString()}`;
  };
  return { academic: href("academic"), general: href("general"), all: href("all") };
}

/**
 * The header's dropdowns side by side on one line. Phones: left-aligned and swipeable sideways
 * when they don't fit (no scrollbar shown); wider screens: centred.
 */
export function FilterRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-1 flex max-w-full flex-nowrap justify-start gap-2 overflow-x-auto px-1 py-1 sm:justify-center [&>*]:shrink-0" style={{ scrollbarWidth: "none" }}>
      {children}
    </div>
  );
}
