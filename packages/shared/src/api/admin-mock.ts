// Mock tests built in the admin panel (migrations 20270113090000_mock_test_sets.sql and
// 20270114090000_mock_only_content.sql). Staff choose a mock-only Listening test, Academic Reading
// test, Writing Task 1 and Task 2 (made in each section's Mock tab; each used in one mock test),
// and the plan it needs: Gold (Gold and Platinum students) or Platinum (Platinum only). No
// Speaking. A finished one can be queued for a Sunday: it's published at 06:00 India time.
// The database checks the same rules on save, queue and publish; this mirrors them for the form.
import { z } from "zod";
import { ContentStatus } from "./admin-reading";
import { MockSetPlan } from "./mock-test";

const optionalId = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid().nullable());

/** The editor form (create and update). */
export const MockSetInput = z
  .object({
    title: z.string().trim().min(1, "Give the mock test a name").max(200),
    min_plan: MockSetPlan,
    sort_order: z.coerce.number().int().min(1).max(99),
    listening_test_id: optionalId,
    reading_test_id: optionalId,
    writing_t1_task_id: optionalId,
    writing_t2_task_id: optionalId,
  })
  .strict();
export type MockSetInput = z.infer<typeof MockSetInput>;

/** A mock_test_sets row as the admin list and editor read it. */
export const AdminMockSet = z.object({
  id: z.uuid(),
  title: z.string(),
  test_type: z.enum(["academic", "general"]),
  min_plan: MockSetPlan,
  status: ContentStatus,
  sort_order: z.number().int(),
  listening_test_id: z.uuid().nullable(),
  reading_test_id: z.uuid().nullable(),
  writing_t1_task_id: z.uuid().nullable(),
  writing_t2_task_id: z.uuid().nullable(),
  /** Queued: published on this Sunday (YYYY-MM-DD) at 06:00 India time. */
  publish_on: z.iso.date().nullable(),
  published_at: z.string().nullable(),
  updated_at: z.string(),
});
export type AdminMockSet = z.infer<typeof AdminMockSet>;

/** A choice in one of the editor's pickers. */
/** `usedBy`: the mock test that already has it (each piece of mock content is in one mock test). */
export type MockPartOption = { id: string; title: string; published: boolean; usedBy?: string };
export type MockPartOptions = {
  listening: MockPartOption[];
  reading: MockPartOption[];
  writing_t1: MockPartOption[];
  writing_t2: MockPartOption[];
};

export const MOCK_PARTS = [
  { key: "listening_test_id", options: "listening", label: "Listening test" },
  { key: "reading_test_id", options: "reading", label: "Reading test (Academic)" },
  { key: "writing_t1_task_id", options: "writing_t1", label: "Writing Task 1 (Academic)" },
  { key: "writing_t2_task_id", options: "writing_t2", label: "Writing Task 2" },
] as const;

/** What stops a mock test being published (empty: it can be). */
export function mockSetPublishProblems(set: Pick<AdminMockSet, (typeof MOCK_PARTS)[number]["key"]>, options: MockPartOptions): string[] {
  const problems: string[] = [];
  for (const part of MOCK_PARTS) {
    const id = set[part.key];
    if (!id) {
      problems.push(`Choose the ${part.label}.`);
      continue;
    }
    const option = options[part.options].find((o) => o.id === id);
    if (!option) problems.push(`The ${part.label} isn't available any more: choose another.`);
    else if (!option.published) problems.push(`Publish the ${part.label} first.`);
  }
  return problems;
}

export const mockPlanLabels: Record<MockSetPlan, string> = {
  gold: "Gold and Platinum",
  platinum: "Platinum only",
};

/** A Sunday as YYYY-MM-DD (local calendar date, no time zone shift). */
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The next `count` Sundays after `today` (YYYY-MM-DD, India), for the queue (never today itself). */
export function upcomingSundays(today: string, count = 8): string[] {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const day = new Date(y, m - 1, d);
  day.setDate(day.getDate() + (7 - day.getDay() || 7));
  return Array.from({ length: count }, (_, i) => {
    const next = new Date(day);
    next.setDate(day.getDate() + 7 * i);
    return ymd(next);
  });
}

/** The first of the upcoming Sundays that no other queued mock test has. */
export function nextFreeSunday(today: string, taken: (string | null)[]): string {
  const sundays = upcomingSundays(today, 104);
  return sundays.find((s) => !taken.includes(s)) ?? sundays[0]!;
}

/** "Sun, 13 Dec 2026" for a YYYY-MM-DD date. */
export function sundayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
