import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Delete your account · Prepora" };

// M11-F1: the public "how to delete your account" page app stores ask for (routes.deleteAccount).
// The deletion itself: Settings → Delete your account (M11-F5) → delete-account (M11-B1).

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your Prepora account">
      <Section title="Delete it yourself">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5">
          <li>
            <Link href={routes.login} className="underline underline-offset-4">
              Log in
            </Link>{" "}
            to Prepora.
          </li>
          <li>
            Open{" "}
            <Link href={routes.settings} className="underline underline-offset-4">
              Settings
            </Link>{" "}
            from the menu under your photo.
          </li>
          <li>Under &quot;Delete your account&quot;, choose Delete my account, type DELETE and confirm.</li>
        </ol>
        <p>
          It happens straight away. If you want a copy of your data, choose &quot;Download my data&quot; on the same page first.
        </p>
      </Section>
      <Section title="Can't log in?">
        <p>
          Email {business.supportEmail} from the address you signed up with and ask us to delete your account. We do it within 30 days
          and confirm by email.
        </p>
      </Section>
      <Section title="What is deleted">
        <ul>
          <li>Your account and profile: name, email, exam goals and settings.</li>
          <li>Your practice: answers, essays, photos of handwriting, voice recordings, transcripts, scores and feedback.</li>
          <li>Your study plan, mock tests, credits and usage.</li>
        </ul>
      </Section>
      <Section title="What is kept">
        <p>
          Payment records (amount, date, plan and the payment provider&apos;s reference) are kept for accounting and tax, without your name,
          email or phone number. A plan you pay for monthly stops renewing when the account is deleted; time and credits left on it are
          lost.
        </p>
      </Section>
    </LegalPage>
  );
}
