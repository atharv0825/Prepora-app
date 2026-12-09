// Mock tests built in the admin panel (migration 20270113090000_mock_test_sets.sql). Staff choose
// a Listening test, an Academic Reading test, Writing Task 1 and Task 2 and a Speaking Part 2 cue
// card, and the plan it needs: Gold (Gold and Platinum students) or Platinum (Platinum only).
// The database checks the same rules on save and on publish; this mirrors them for the form.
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
    speaking_card_id: optionalId,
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
  speaking_card_id: z.uuid().nullable(),
  published_at: z.string().nullable(),
  updated_at: z.string(),
});
export type AdminMockSet = z.infer<typeof AdminMockSet>;

/** A choice in one of the editor's pickers. */
export type MockPartOption = { id: string; title: string; published: boolean; note?: string };
export type MockPartOptions = {
  listening: MockPartOption[];
  reading: MockPartOption[];
  writing_t1: MockPartOption[];
  writing_t2: MockPartOption[];
  /** Cue cards; `published` also needs a published Part 3 discussion. */
  speaking_card: MockPartOption[];
};

export const MOCK_PARTS = [
  { key: "listening_test_id", options: "listening", label: "Listening test" },
  { key: "reading_test_id", options: "reading", label: "Reading test (Academic)" },
  { key: "writing_t1_task_id", options: "writing_t1", label: "Writing Task 1 (Academic)" },
  { key: "writing_t2_task_id", options: "writing_t2", label: "Writing Task 2" },
  { key: "speaking_card_id", options: "speaking_card", label: "Speaking Part 2 cue card" },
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
    else if (!option.published)
      problems.push(part.options === "speaking_card" ? `Publish the cue card and a Part 3 discussion for it first.` : `Publish the ${part.label} first.`);
  }
  return problems;
}

export const mockPlanLabels: Record<MockSetPlan, string> = {
  gold: "Gold and Platinum",
  platinum: "Platinum only",
};
