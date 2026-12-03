import * as Sentry from "@sentry/nextjs";
import { withPosthog } from "./posthog";
import type { AnalyticsEvent, AnalyticsEvents, AnalyticsPerson } from "@prepora/shared/analytics";

// Typed PostHog wrapper (M0-I2) + user identity for PostHog and Sentry (M1-F4).
// Only events from packages/shared/src/analytics.ts compile. Safe to call anywhere on the client:
// a no-op when PostHog / Sentry weren't initialised (no key, local dev). PostHog loads after the
// page is idle (M11-F4); calls made before then run once it's ready (./posthog.ts).

export function track<E extends AnalyticsEvent>(event: E, properties: AnalyticsEvents[E]): void {
  if (typeof window === "undefined") return;
  withPosthog((ph) => ph.capture(event, properties));
}

/**
 * Attach this browser's analytics and errors to the signed-in user. Our user id (a UUID) only:
 * never the email or name. PostHog: identify once per user (a repeat would send another
 * $identify event); person properties are updated each time.
 */
export function identifyUser(userId: string, person: AnalyticsPerson): void {
  Sentry.setUser({ id: userId });
  if (typeof window === "undefined") return;
  withPosthog((ph) => {
    if (ph.get_distinct_id() === userId) ph.setPersonProperties(person);
    else ph.identify(userId, person);
  });
}

/** On logout, so the next person on this device isn't merged with the last one. */
export function resetUser(): void {
  Sentry.setUser(null);
  if (typeof window === "undefined") return;
  withPosthog((ph) => ph.reset());
}
