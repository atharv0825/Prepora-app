import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { REFUND_DAYS, business } from "@/lib/business";

export const metadata: Metadata = { title: "Refunds and cancellation · Prepora" };

export default function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellation">
      <Section title="No autopay">
        <ul>
          <li>Every purchase is paid once: a month of a plan, a 3-month exam pack or a credit top-up. Nothing renews by itself, so there is nothing to cancel.</li>
          <li>When a month ends you&apos;re back on Free, unless you pay for another month. You can do that in the last 7 days of your month.</li>
          <li>You can upgrade from Gold to Platinum in Settings at any time, paying the difference for the time left.</li>
        </ul>
      </Section>
      <Section title="Refunds">
        <ul>
          <li>
            You can get a full refund of a purchase (a plan payment, an exam pack or a top-up) if you ask within {REFUND_DAYS} days and
            none of the credits it gave you have been used.
          </li>
          <li>Once its credits have been used, or after {REFUND_DAYS} days, a purchase isn&apos;t refundable.</li>
          <li>
            A duplicate charge, or a payment that didn&apos;t add your plan or credits, is refunded in full or put right, whenever you
            tell us.
          </li>
          <li>Nothing here limits rights you have under consumer law.</li>
        </ul>
      </Section>
      <Section title="How to ask">
        <p>
          Email {business.supportEmail} with your account email, the payment date and the amount. Approved refunds go back to the
          original payment method, usually within 5 to 7 working days.
        </p>
      </Section>
    </LegalPage>
  );
}
