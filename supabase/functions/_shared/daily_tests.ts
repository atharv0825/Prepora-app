// Daily full tests (M10-B1) for the Edge Functions. Contract: packages/shared/src/api/daily-tests.ts.
//
// Paid plans may do plans.limits.daily_full_tests NEW pieces of each kind a day (Reading /
// Listening tests; Writing Task 1 / Task 2; Speaking Part 1 / 2 / 3 topics). The database counts
// them when the result is saved (record_test_attempt; a trigger on writing_submissions and
// speaking_responses, which raises PT429 over the limit). Before spending AI money, the
// functions check with a dry run, so a student at the limit isn't charged for scoring.

import type { DbClient } from "./auth.ts";
import { errors, HttpError } from "./errors.ts";

export type PracticeModule = "reading" | "listening" | "writing" | "speaking";

type Refused = { ok: false; code: "daily_tests_reached"; module: PracticeModule; used: number; limit: number; resets_at: string };

const NAMES: Record<PracticeModule, string> = { reading: "Reading tests", listening: "Listening tests", writing: "Writing tasks", speaking: "Speaking topics" };

function refusedError(r: Refused): HttpError {
  const { ok: _ok, code: _code, ...details } = r;
  const err = errors.dailyTestsReached(`You've done today's new ${NAMES[r.module]}. More tomorrow.`);
  return new HttpError(err.status, err.code, err.message, details);
}

function isRefused(v: unknown): v is Refused {
  const r = v as Refused;
  return typeof r === "object" && r !== null && r.ok === false && r.code === "daily_tests_reached";
}

/** Throws 429 daily_tests_reached when this new item would pass today's limit (counts nothing). */
export async function checkDailyTest(db: DbClient, userId: string, module: PracticeModule, part: number, itemId: string): Promise<void> {
  const { data, error } = await db.rpc("use_daily_test", {
    p_user_id: userId,
    p_module: module,
    p_part: part,
    p_item_id: itemId,
    p_dry: true,
  });
  if (error) throw new Error(`use_daily_test: ${error.code} ${error.message}`);
  if (isRefused(data)) throw refusedError(data);
}

/** The 429 for a save the database refused (PT429 from the trigger), else null. */
export function dailyTestsErrorFrom(error: { code?: string; details?: string | null } | null): HttpError | null {
  if (error?.code !== "PT429") return null;
  try {
    const parsed = JSON.parse(error.details ?? "");
    if (isRefused(parsed)) return refusedError(parsed);
  } catch {
    // fall through
  }
  return errors.dailyTestsReached();
}

/** record_test_attempt's refusal → 429. */
export function dailyTestsRefusal(v: unknown): HttpError | null {
  return isRefused(v) ? refusedError(v) : null;
}
