import * as Sentry from "@sentry/nextjs";
import { markPosthogPending, setPosthog } from "@/lib/analytics/posthog";
import { posthogPersistence, readConsent } from "@/lib/cookie-consent";
import {
  appEnvironment,
  sentryDataCollection,
  sentryTracesSampleRate,
} from "@prepora/shared/observability";

// Browser-side Sentry and PostHog (M0-I2). Runs once, before the app becomes interactive.
// Both stay off unless their public keys were set at build time (GitHub variables
// SENTRY_DSN_WEB / POSTHOG_KEY, or .env.local), so local dev and forks send nothing.

const environment = appEnvironment(window.location.hostname);
const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn: sentryDsn || undefined,
  enabled: Boolean(sentryDsn) && environment !== "development",
  environment,
  release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
  tracesSampleRate: sentryTracesSampleRate,
  dataCollection: sentryDataCollection,
});

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
if (posthogKey && environment !== "development") {
  // Loaded once the page has painted and gone idle (M11-F4): it's ~120 KB and nothing on screen
  // needs it. Events tracked before then wait (lib/analytics/posthog.ts).
  markPosthogPending();
  const load = () =>
    import("posthog-js").then(({ default: posthog }) => {
      posthog.init(posthogKey, {
        api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
        // Connected only: nothing is captured automatically. Events from
        // packages/shared/src/analytics.ts are sent explicitly via @/lib/analytics, one milestone at a time.
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: false, // Sentry handles errors
        disable_session_recording: true, // only after every text input is masked (plan §7)
        person_profiles: "identified_only",
        // Cookies / localStorage only after "Accept analytics" in the cookie notice (M11-F1); memory otherwise.
        persistence: posthogPersistence(readConsent()),
      });
      posthog.register({ environment, app_version: process.env.NEXT_PUBLIC_APP_VERSION });
      setPosthog(posthog);
    });
  const later = () => void load().catch((err) => console.warn("PostHog didn't load", err));
  if ("requestIdleCallback" in window) window.requestIdleCallback(later, { timeout: 5000 });
  else setTimeout(later, 2000);
}

// Records client-side navigations as breadcrumbs.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
