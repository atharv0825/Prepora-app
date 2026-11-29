import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";

export const metadata: Metadata = { title: "Privacy policy · Prepora" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <Section title="Who is responsible">
        <p>
          {business.legalName}, {business.address}, runs Prepora and decides how your data is used. Contact: {business.supportEmail}.
        </p>
      </Section>
      <Section title="What we collect">
        <ul>
          <li>From Google when you sign in: your name and email address.</li>
          <li>What you tell us: test type, target band, exam date, country and time zone.</li>
          <li>Your practice: answers, essays, photos of handwriting, voice recordings, transcripts, scores and feedback.</li>
          <li>Payments: plan, amount, currency, status and provider reference numbers. We never see or store your card or bank details.</li>
          <li>Technical data: error reports and basic usage events, used to fix faults and improve the service.</li>
          <li>If you join the waitlist: your email address and country.</li>
        </ul>
      </Section>
      <Section title="Why we use it">
        <p>
          To sign you in, score your practice, show your progress, take payments, prevent abuse, fix problems and answer you. We
          don&apos;t sell your data or use it for advertising.
        </p>
      </Section>
      <Section title="Who processes it for us">
        <ul>
          <li>Supabase (database and sign-in) and Cloudflare (hosting and file storage).</li>
          <li>Google (sign-in, speech, handwriting and voice features) and DeepSeek (text scoring and feedback).</li>
          <li>Razorpay and Paddle (payments).</li>
          <li>PostHog (usage events) and Sentry (error reports).</li>
        </ul>
        <p>These providers may process data outside your country.</p>
      </Section>
      <Section title="Cookies">
        <p>We use cookies needed to keep you signed in and remember your settings. We don&apos;t use advertising cookies.</p>
      </Section>
      <Section title="How long we keep it">
        <p>
          We keep your account and practice data while your account exists. When you ask us to delete your account we delete it, except
          records the law requires us to keep, such as payment records.
        </p>
      </Section>
      <Section title="Your rights">
        <p>
          You can ask to see, correct, export or delete your data, or withdraw consent, by emailing {business.supportEmail}. We reply
          within 30 days. You can also complain to your data protection authority.
        </p>
      </Section>
    </LegalPage>
  );
}
