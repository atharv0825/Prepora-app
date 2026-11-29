import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Terms of service · Prepora" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service">
      <Section title="Who we are">
        <p>
          Prepora is an online IELTS practice service run by {business.legalName}, {business.address}. By using Prepora you agree to
          these terms. Prepora is independent: it is not affiliated with or endorsed by the owners of the IELTS test (British Council,
          IDP: IELTS Australia and Cambridge University Press &amp; Assessment).
        </p>
      </Section>
      <Section title="Your account">
        <p>
          You sign in with Google. You must be at least 13, and if you are under 18 a parent or guardian must agree to these terms and
          make any purchase. One account is for one person.
        </p>
      </Section>
      <Section title="Practice scores">
        <p>
          Band scores and feedback are produced by AI and are estimates to help you practise. They are not official IELTS results and we
          don&apos;t promise any score in your real test.
        </p>
      </Section>
      <Section title="Plans, credits and payments">
        <ul>
          <li>Monthly plans renew automatically each month until they are cancelled.</li>
          <li>3-month exam packs and credit top-ups are paid once and don&apos;t renew.</li>
          <li>AI credits pay for AI scoring and features. Unused monthly credits don&apos;t roll over. Credits have no cash value.</li>
          <li>Prices are shown in your currency before you pay. We announce price changes before they apply to a renewal.</li>
          <li>
            Payments in India are processed by Razorpay. Elsewhere, Paddle is the merchant of record and its buyer terms also apply.
          </li>
          <li>
            Cancellation and refunds are covered in the{" "}
            <Link href={routes.refunds} className="underline underline-offset-4">
              refund and cancellation policy
            </Link>
            .
          </li>
        </ul>
      </Section>
      <Section title="Fair use">
        <p>
          Don&apos;t share your account, copy or resell our tests, collect content automatically, upload unlawful material or try to get
          around plan limits or security. We may suspend an account that does.
        </p>
      </Section>
      <Section title="Your work">
        <p>
          What you write and record stays yours. You let us store and process it, including with AI providers, to score it and run the
          service.
        </p>
      </Section>
      <Section title="Delivery">
        <p>
          Prepora is a digital service; nothing is shipped. A plan or credits are added to your account as soon as the payment is
          confirmed, normally within a few minutes.
        </p>
      </Section>
      <Section title="Liability">
        <p>
          We work to keep Prepora available and accurate but can&apos;t guarantee it will never fail. As far as the law allows, our total
          liability is limited to what you paid us in the 3 months before the claim.
        </p>
      </Section>
      <Section title="Changes and law">
        <p>
          We may update these terms and will change the date above when we do. Indian law applies, and the courts of{" "}
          {business.jurisdiction} have jurisdiction. Questions: {business.supportEmail}.
        </p>
      </Section>
    </LegalPage>
  );
}
