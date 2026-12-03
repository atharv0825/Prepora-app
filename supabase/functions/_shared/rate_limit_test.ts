// M11-B2: what a refused request answers.
import { rateLimitError, RATE_LIMITS } from "./rate_limit.ts";

const assert = (cond: boolean, msg: string) => {
  if (!cond) throw new Error(msg);
};

Deno.test("rateLimitError: 429 rate_limited, says when to try again", () => {
  const minute = rateLimitError({ allowed: false, limit: "minute", retry_after: 23 });
  assert(minute.status === 429 && minute.code === "rate_limited", "429 rate_limited");
  assert(minute.message.includes("23 seconds"), minute.message);
  const hour = rateLimitError({ allowed: false, limit: "hour", retry_after: 1500 });
  assert(hour.message.includes("25 minutes"), hour.message);
  assert((hour.details as { limit: string }).limit === "hour", "details say which limit");
  assert(rateLimitError({ allowed: false }).message.includes("60 seconds"), "a default wait");
});

Deno.test("RATE_LIMITS: every hourly limit is above the per-minute one", () => {
  for (const [k, v] of Object.entries(RATE_LIMITS)) assert(v.perHour > v.perMinute && v.perMinute > 0, k);
});
