// Per-user request limits (M11-B2). The handler's `rateLimit` option calls enforceRateLimit()
// right after sign-in. Counting is atomic in Postgres (rate_limit_hit, 20261226090000_rate_limits.sql):
// fixed one-minute and one-hour windows per user and function.
//
// If the counter can't be reached, the request goes ahead (logged): a database hiccup shouldn't
// block students, and credits still cap what they can spend.

import type { DbClient } from "./auth.ts";
import { HttpError } from "./errors.ts";

export interface RateLimit {
  perMinute: number;
  perHour: number;
}

/** Limits for each function that uses it. Generous for real use; the point is stopping floods. */
export const RATE_LIMITS = {
  scoreWriting: { perMinute: 6, perHour: 40 },
  ocrWriting: { perMinute: 10, perHour: 60 },
  scoreSpeaking: { perMinute: 10, perHour: 80 },
  examinerTurn: { perMinute: 30, perHour: 300 },
  examinerLive: { perMinute: 10, perHour: 60 },
  gradeTest: { perMinute: 10, perHour: 100 },
  listeningAudio: { perMinute: 10, perHour: 100 },
  checkout: { perMinute: 10, perHour: 40 },
  deleteAccount: { perMinute: 3, perHour: 10 },
} as const satisfies Record<string, RateLimit>;

type HitResult = { allowed: boolean; limit?: "minute" | "hour"; retry_after?: number };

/** The error for a refused request: 429, with when to try again. */
export function rateLimitError(hit: HitResult): HttpError {
  const wait = Math.max(1, hit.retry_after ?? 60);
  const when = wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`;
  return new HttpError(429, "rate_limited", `Too many requests. Please wait ${when} and try again.`, {
    limit: hit.limit ?? "minute",
    retry_after: wait,
  });
}

export async function enforceRateLimit(db: DbClient, userId: string, key: string, limit: RateLimit): Promise<void> {
  const { data, error } = await db.rpc("rate_limit_hit", {
    p_user_id: userId,
    p_key: key,
    p_per_minute: limit.perMinute,
    p_per_hour: limit.perHour,
  });
  if (error) {
    console.warn(`[rate-limit] ${key}: counter unavailable, letting the request through (${error.code})`);
    return;
  }
  const hit = data as unknown as HitResult;
  if (!hit?.allowed) throw rateLimitError(hit);
}
