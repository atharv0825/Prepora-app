// Difficulty and topic on practice items (2026-12): the students' filters in every section, set by
// staff in the builders or with "Difficulty:" / "Topic:" lines in an imported draft. Pure.
import { z } from "zod";

export const DIFFICULTIES = ["normal", "medium", "hard"] as const;
export const Difficulty = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof Difficulty>;

export const difficultyLabels: Record<Difficulty, string> = { normal: "Normal", medium: "Medium", hard: "Hard" };

/** Topic text as stored: trimmed, single spaces, 1–60 characters; empty = no topic. */
export const Topic = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().max(60, "At most 60 characters"))
  .transform((s) => (s === "" ? null : s));

export const ContentTags = z.object({ difficulty: Difficulty, topic: Topic.nullable().default(null) });
export type ContentTags = z.infer<typeof ContentTags>;

/** Suggested topics (the admin's list); staff may type another. Common IELTS themes. */
export const SUGGESTED_TOPICS = [
  "Animals",
  "Art & Culture",
  "Business & Work",
  "Crime & Law",
  "Education",
  "Environment",
  "Family & Relationships",
  "Food & Health",
  "Government & Society",
  "History",
  "Hobbies & Leisure",
  "Hometown & Places",
  "Media & Advertising",
  "Science",
  "Sport",
  "Technology",
  "Transport",
  "Travel & Tourism",
] as const;

const DIFFICULTY_WORDS: Record<string, Difficulty> = {
  normal: "normal",
  easy: "normal",
  basic: "normal",
  medium: "medium",
  moderate: "medium",
  intermediate: "medium",
  hard: "hard",
  difficult: "hard",
  advanced: "hard",
};

/** "Hard", "difficult", "Easy" … → a difficulty, or null if the word isn't one. */
export function difficultyFromText(text: string): Difficulty | null {
  return DIFFICULTY_WORDS[text.trim().toLowerCase().replace(/[.*_]/g, "")] ?? null;
}

const TAG_LINE = /^\s*[*_#>-]*\s*(difficulty|level|topic|theme)\s*[*_]*\s*[:\-–]\s*[*_]*\s*(.+?)\s*[*_]*\s*$/i;

/**
 * A draft line "Difficulty: Hard" / "Level - easy" / "Topic: Environment" / "**Theme:** Travel" →
 * what it sets, or null if the line isn't one. An unknown difficulty word → { invalid }.
 */
export function parseTagLine(line: string): { difficulty: Difficulty } | { topic: string } | { invalid: string } | null {
  const m = TAG_LINE.exec(line);
  if (!m) return null;
  const key = m[1]!.toLowerCase();
  const value = m[2]!.replace(/[*_]+$/g, "").trim();
  if (key === "difficulty" || key === "level") {
    const d = difficultyFromText(value);
    return d ? { difficulty: d } : { invalid: `"${value}" isn't a difficulty: use Normal, Medium or Hard.` };
  }
  const topic = Topic.safeParse(value);
  return topic.success && topic.data ? { topic: topic.data } : { invalid: `Topic "${value}" is too long (60 characters at most).` };
}

/** Distinct topics of a list, sorted, for the students' Topic filter. */
export function topicsOf(items: readonly { topic: string | null }[]): string[] {
  return [...new Set(items.map((i) => i.topic).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b));
}

const PLAN_ORDER = ["free", "gold", "platinum"];

/** A list filtered by ?level= and ?topic= ("all" or missing = no filter). Items open to Free come
 *  first, then Gold, then Platinum (when the items say: min_plan), and inside each plan the easiest
 *  first: Normal, Medium, Hard. Otherwise the list keeps its own order (the sort is stable). */
export function filterByTags<T extends { difficulty: Difficulty; topic: string | null; min_plan?: string }>(items: readonly T[], level: string, topic: string): T[] {
  const plan = (i: T) => (i.min_plan ? PLAN_ORDER.indexOf(i.min_plan) : 0);
  return items
    .filter((i) => (level === "all" || i.difficulty === level) && (topic === "all" || i.topic === topic))
    .sort((a, b) => plan(a) - plan(b) || DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty));
}
