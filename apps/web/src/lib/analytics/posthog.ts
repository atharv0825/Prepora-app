import type { PostHog } from "posthog-js";

// PostHog is loaded after the page has painted and gone idle (M11-F4: ~120 KB of script off the
// critical path). Until then, calls wait here and run once it's ready. When PostHog isn't
// configured (no key, local dev) nothing waits: calls are simply dropped.

let instance: PostHog | null = null;
let pending = false;
const queue: ((ph: PostHog) => void)[] = [];
const MAX_QUEUED = 50;

/** instrumentation-client: PostHog is configured and on its way. */
export function markPosthogPending(): void {
  pending = true;
}

/** instrumentation-client: PostHog is initialised; run what waited. */
export function setPosthog(ph: PostHog): void {
  instance = ph;
  for (const fn of queue.splice(0)) fn(ph);
}

/** Runs `fn` with PostHog now, or once it has loaded; a no-op when PostHog is off. */
export function withPosthog(fn: (ph: PostHog) => void): void {
  if (instance) return fn(instance);
  if (pending && queue.length < MAX_QUEUED) queue.push(fn);
}

/** For tests. */
export function resetPosthogForTests(): void {
  instance = null;
  pending = false;
  queue.length = 0;
}
