// Daily full practice tests contract (M10-C1).
//
// Paid plans differ by how many NEW full practice tests a student can start each day, in EACH
// section: plans.limits.daily_full_tests (Gold 2, Platinum 4). 0 means the plan has no daily
// allowance and uses the monthly ones instead (Free: reading_tests, listening_tests,
// practice_sessions in credits.ts). "New" = a test the student hasn't done yet (pick_next, M8.7).
//
// A full test is a whole test: Reading (3 passages, 40 questions), Listening (4 sections, 40
// questions), Writing (Task 1 + Task 2), Speaking (Parts 1–3). It counts when it STARTS, so
// leaving one half-way still uses it. The day is the student's local date (profiles.timezone,
// else UTC, as for streaks) and resets at their midnight.
//
// Counted in daily_test_usage (migration …_m10_contract.sql) by use_daily_test(user_id, module)
// → DailyTestResult (M10-B1); read with get_my_daily_tests() → DailyTests.
//
// Reading and Listening use no AI at all: answers are matched and the number correct becomes a
// band with the official tables (ielts/bands.ts, ielts/listening.ts). Writing and Speaking are
// scored by AI and still cost credits on top of the daily test.
import { z } from "zod";
import type { ApiErrorCode } from "./errors";

export const practiceModules = ["reading", "listening", "writing", "speaking"] as const;
export type PracticeModule = (typeof practiceModules)[number];
export const PracticeModule = z.enum(practiceModules);

const count = z.number().int().min(0);
const isoDate = z.iso.date();

/** One section's count for today. */
export const DailyTestUsage = z
  .object({
    module: PracticeModule,
    used: count,
    /** plans.limits.daily_full_tests (the same for every section). */
    limit: count,
  })
  .strict();
export type DailyTestUsage = z.infer<typeof DailyTestUsage>;

/** get_my_daily_tests() (M10-B1): today's counts for the signed-in student. */
export const DailyTests = z
  .object({
    /** False on plans with no daily allowance (Free): the monthly allowances apply. */
    applies: z.boolean(),
    timezone: z.string().min(1),
    /** Today in the student's time zone. */
    day: isoDate,
    /** The student's next local midnight, when every count goes back to 0. */
    resets_at: z.iso.datetime({ offset: true }),
    /** One entry per section, in practiceModules order. */
    modules: z.array(DailyTestUsage).length(practiceModules.length),
  })
  .strict()
  .refine((d) => d.modules.every((m, i) => m.module === practiceModules[i]), {
    message: "One entry per section, in order",
  });
export type DailyTests = z.infer<typeof DailyTests>;

/** use_daily_test(user_id, module) (M10-B1). Errors are values, so the Edge Function maps them. */
export const DailyTestResult = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      /** False when nothing was counted: a repeat, a plan without a daily limit (limit 0), or a dry check. */
      counted: z.boolean(),
      module: PracticeModule,
      used: count,
      limit: count,
      resets_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      code: z.literal("daily_tests_reached"),
      module: PracticeModule,
      used: count,
      limit: count,
      resets_at: z.iso.datetime({ offset: true }),
    })
    .strict(),
]);
export type DailyTestResult = z.infer<typeof DailyTestResult>;

// ── Error ───────────────────────────────────────────────────────────────────────────────────
export const DAILY_TESTS_CODE = "daily_tests_reached" as const satisfies ApiErrorCode;
/** 429: wait until tomorrow (or upgrade). Matches errors.dailyTestsReached in the Edge Functions. */
export const DAILY_TESTS_STATUS = 429;

export const PLATINUM_DAILY_TESTS = 4;

/** What the student sees when today's tests are used. Gold is told Platinum has more. */
export function dailyTestsMessage(limit: number, plan: "free" | "gold" | "platinum"): { title: string; body: string } {
  const tests = `${limit} new full ${limit === 1 ? "test" : "tests"}`;
  const upgrade = plan === "gold" ? ` Platinum gets ${PLATINUM_DAILY_TESTS} a day.` : "";
  return {
    title: "That's today's tests",
    body: `You've started today's ${tests} in this section. More tomorrow.${upgrade}`,
  };
}

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────
/** Tests left today in a section (never negative). */
export function dailyTestsLeft(usage: Pick<DailyTestUsage, "used" | "limit">): number {
  return Math.max(0, usage.limit - usage.used);
}

/** "2 of 4 new tests left today". */
export function dailyTestsText(usage: Pick<DailyTestUsage, "used" | "limit">): string {
  const left = dailyTestsLeft(usage);
  return `${left} of ${usage.limit} new ${usage.limit === 1 ? "test" : "tests"} left today`;
}
