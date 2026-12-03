"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@prepora/ui/components/button";
import { withPosthog } from "@/lib/analytics/posthog";
import { CONSENT_EVENT, type Consent, posthogPersistence, readConsent, reopenConsent, writeConsent } from "@/lib/cookie-consent";
import { routes } from "@/lib/routes";

// The cookie notice (M11-F1): a small card at the bottom of every page until the visitor chooses.
// "Accept analytics" lets PostHog store its anonymous id; "Essential only" keeps it in memory.
// Shown after the first render only (the choice lives in localStorage), so the server HTML never has it.

function apply(consent: Consent | null) {
  withPosthog((ph) => ph.set_config({ persistence: posthogPersistence(consent) }));
}

export function CookieNotice() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => setOpen(readConsent() === null);
    sync();
    window.addEventListener(CONSENT_EVENT, sync);
    return () => window.removeEventListener(CONSENT_EVENT, sync);
  }, []);

  if (!open) return null;
  const choose = (c: Consent) => {
    writeConsent(c);
    apply(c);
  };

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-xl flex-col gap-3 rounded-3xl border border-foreground/10 bg-card/90 p-4 text-sm shadow-lg backdrop-blur-xl sm:bottom-5 sm:p-5"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      data-testid="cookie-notice"
    >
      <p>
        We use cookies that keep you signed in and remember your settings. With your OK, we also use analytics cookies to see which
        features are used. No advertising.{" "}
        <Link href={routes.cookies} className="underline underline-offset-4">
          Cookie details
        </Link>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => choose("analytics")}>
          Accept analytics
        </Button>
        <Button size="sm" variant="outline" onClick={() => choose("essential")}>
          Essential only
        </Button>
      </div>
    </div>
  );
}

/** On /cookies: forget the choice so the notice asks again. */
export function ChangeCookieChoice() {
  return (
    <Button
      variant="outline"
      className="self-start"
      onClick={() => {
        apply(null);
        reopenConsent();
      }}
    >
      Change your cookie choice
    </Button>
  );
}
