// Cookie consent (M11-F1). Prepora needs a few cookies to work (sign-in, settings) and asks before
// using analytics storage: PostHog keeps an anonymous id in a cookie and localStorage only after the
// visitor chooses "Accept analytics"; until then it runs in memory (nothing stored, a new id each visit).
// The choice is kept in localStorage on this device; /cookies lets the visitor change it.

export const CONSENT_KEY = "prepora:cookie-consent";
/** Fired on window when the choice changes or the notice should open again. */
export const CONSENT_EVENT = "prepora:cookie-consent";

export type Consent = "analytics" | "essential";

export function readConsent(): Consent | null {
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === "analytics" || v === "essential" ? v : null;
  } catch {
    return null;
  }
}

export function writeConsent(value: Consent): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Storage blocked: the notice simply shows again next time.
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

/** Forget the choice and show the notice again (the "Change your choice" button on /cookies). */
export function reopenConsent(): void {
  try {
    window.localStorage.removeItem(CONSENT_KEY);
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

/** PostHog's storage for a choice: cookie + localStorage with consent, memory without. */
export const posthogPersistence = (consent: Consent | null) => (consent === "analytics" ? "localStorage+cookie" : "memory") as "localStorage+cookie" | "memory";
