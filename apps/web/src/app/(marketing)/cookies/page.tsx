import type { Metadata } from "next";
import { ChangeCookieChoice } from "@/components/legal/cookie-notice";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";

export const metadata: Metadata = { title: "Cookies · Prepora" };

// M11-F1: what the cookie notice is about. Keep this list in step with the app: every cookie and
// browser storage key it sets (grep for cookies.set, localStorage.setItem, sessionStorage.setItem).

const ESSENTIAL: [string, string, string][] = [
  ["sb-…-auth-token", "Keeps you signed in (Supabase).", "Until you log out"],
  ["prepora_auth_event", "Notes that you just signed up or logged in, so it's counted once.", "2 minutes"],
  ["prepora_pick_…", "Remembers which test \"Pick for me\" chose, so the same one opens again.", "1 day"],
  ["prepora-mock-banner-hidden", "Hides the \"mock test in progress\" bar after you close it.", "30 days"],
  ["prepora:live-splash (session storage)", "Plays the short green animation once when the voice examiner opens.", "Until the tab closes"],
  ["prepora:theme (local storage)", "Light, dark or system appearance.", "Until you change it"],
  ["prepora:cookie-consent (local storage)", "Your choice in the cookie notice.", "Until you change it"],
  ["prepora:reading:…, prepora:listening:…, prepora:writing:… (local storage)", "Your answers while you take a test, so a refresh doesn't lose them. Deleted when you submit.", "Until you submit"],
];

const ANALYTICS: [string, string, string][] = [
  ["ph_…_posthog (cookie and local storage)", "An anonymous id, so PostHog can count how features are used across visits.", "1 year"],
];

function Table({ rows, label }: { rows: [string, string, string][]; label: string }) {
  return (
    // Scrolls sideways on narrow screens: focusable, so it can be scrolled with the keyboard too.
    <div className="overflow-x-auto rounded-xl focus-visible:outline-2 focus-visible:outline-ring" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-2 pr-4 font-medium">Name</th>
            <th className="py-2 pr-4 font-medium">What it&apos;s for</th>
            <th className="py-2 font-medium">How long</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(([name, what, how]) => (
            <tr key={name}>
              <td className="py-2 pr-4 align-top font-mono text-xs">{name}</td>
              <td className="py-2 pr-4 align-top">{what}</td>
              <td className="py-2 align-top whitespace-nowrap">{how}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CookiesPage() {
  return (
    <LegalPage title="Cookies">
      <Section title="In short">
        <p>
          Prepora uses a few cookies and similar browser storage that it needs to work, such as keeping you signed in. It uses analytics
          cookies only if you choose &quot;Accept analytics&quot; in the cookie notice. There are no advertising cookies, and nothing is
          shared with advertisers.
        </p>
      </Section>
      <Section title="Needed for Prepora to work">
        <p>These are always on: without them you couldn&apos;t sign in or keep your answers while you practise.</p>
        <Table rows={ESSENTIAL} label="Cookies needed for Prepora to work" />
      </Section>
      <Section title="Analytics (only if you accept)">
        <p>
          PostHog tells us which features are used, so we know what to improve. With your OK it keeps an anonymous id on your device, so
          visits can be linked. Without it, PostHog stores nothing on your device. Error reports (Sentry) store nothing on your device
          either.
        </p>
        <Table rows={ANALYTICS} label="Analytics cookies" />
      </Section>
      <Section title="Your choice">
        <p>You can change your choice at any time. It&apos;s kept on this device and browser only.</p>
        <ChangeCookieChoice />
        <p className="text-sm text-muted-foreground">Questions: {business.supportEmail}.</p>
      </Section>
    </LegalPage>
  );
}
