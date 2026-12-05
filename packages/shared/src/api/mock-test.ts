// Full mock test contract (M10-C1): a mock_tests row as the student reads it (RLS: own rows).
// The stage and the overall band follow ielts/mock-test.ts; the mock test function (M10-B4)
// writes the rows.
import { z } from "zod";
import { mockStage, type MockBands } from "../ielts/mock-test";

const band = z.number().min(0).max(9).multipleOf(0.5);
const id = z.uuid().nullable();
const timestamp = z.iso.datetime({ offset: true });

export const MockTestStatus = z.enum(["in_progress", "completed", "abandoned"]);
export type MockTestStatus = z.infer<typeof MockTestStatus>;

export const MockTest = z
  .object({
    id: z.uuid(),
    test_type: z.enum(["academic", "general"]),
    status: MockTestStatus,
    listening_attempt_id: id,
    reading_attempt_id: id,
    writing_t1_submission_id: id,
    writing_t2_submission_id: id,
    speaking_session_id: id,
    /** Speaking done part by part: the Part 1, 2 and 3 sessions (else null). */
    speaking_part_session_ids: z.array(z.uuid()).length(3).nullable(),
    listening_band: band.nullable(),
    reading_band: band.nullable(),
    writing_band: band.nullable(),
    speaking_band: band.nullable(),
    overall_band: band.nullable(),
    started_at: timestamp,
    finished_at: timestamp.nullable(),
  })
  .strict();
export type MockTest = z.infer<typeof MockTest>;

/**
 * get_my_mock_week(): full mock tests this week. plans.limits.mock_tests is per week (Gold 2,
 * Platinum 4; 0 = not in the plan). The week starts Monday 00:00 in the student's time zone;
 * every mock test started counts, given-up ones too.
 */
export const MockWeek = z
  .object({
    limit: z.number().int().min(0),
    used: z.number().int().min(0),
    week_start: z.string().min(1),
    resets_at: z.string().min(1),
    timezone: z.string().min(1),
  })
  .strict();
export type MockWeek = z.infer<typeof MockWeek>;

/** The module bands of a row, for the state machine. */
export function mockBandsOf(t: Pick<MockTest, "listening_band" | "reading_band" | "writing_band" | "speaking_band">): MockBands {
  const bands: MockBands = {};
  if (t.listening_band !== null) bands.listening = t.listening_band;
  if (t.reading_band !== null) bands.reading = t.reading_band;
  if (t.writing_band !== null) bands.writing = t.writing_band;
  if (t.speaking_band !== null) bands.speaking = t.speaking_band;
  return bands;
}

/** Where the student is in this mock test. */
export function mockTestStage(t: MockTest) {
  return t.status === "in_progress" ? mockStage(mockBandsOf(t)) : "finished";
}
