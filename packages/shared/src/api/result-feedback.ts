// M12-F3: "Was this band accurate?" under every Writing and Speaking result, and "Send feedback"
// from the app menu. Stored by rate_result / send_feedback (20270120090000_result_feedback.sql).
import { z } from "zod";

export const RESULT_KINDS = ["writing_submission", "speaking_response", "speaking_session"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];

export const RATINGS = ["up", "down"] as const;
export type Rating = (typeof RATINGS)[number];

/** What was wrong, on thumbs down. */
export const DOWN_REASONS = [
  { value: "too_high", label: "Too high" },
  { value: "too_low", label: "Too low" },
  { value: "unhelpful", label: "Feedback was unhelpful" },
] as const;
export type DownReason = (typeof DOWN_REASONS)[number]["value"];

export const NOTE_MAX = 1000;

export const RateResultInput = z
  .object({
    kind: z.enum(RESULT_KINDS),
    targetId: z.uuid(),
    rating: z.enum(RATINGS),
    reason: z.enum(["too_high", "too_low", "unhelpful"]).nullable().default(null),
    note: z.string().trim().max(NOTE_MAX).nullable().default(null),
  })
  .refine((v) => v.rating === "down" || (v.reason === null && !v.note), { message: "A reason or note only goes with thumbs down." });
export type RateResultInput = z.infer<typeof RateResultInput>;

/** The student's saved rating of one result, if any. */
export const SavedRating = z.object({
  rating: z.enum(RATINGS),
  reason: z.enum(["too_high", "too_low", "unhelpful"]).nullable(),
  note: z.string().nullable(),
});
export type SavedRating = z.infer<typeof SavedRating>;

export const SendFeedbackInput = z.object({
  note: z.string().trim().min(1, "Write a few words first.").max(NOTE_MAX),
  page: z.string().max(300).nullable().default(null),
  screenshotPath: z.string().max(300).nullable().default(null),
});
export type SendFeedbackInput = z.infer<typeof SendFeedbackInput>;
