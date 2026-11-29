import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { REFUND_DAYS, business } from "@/lib/business";

export const metadata: Metadata = { title: "Refunds and cancellation · Prepora" };

export default function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellation">
      <Section title="Cancelling a monthly plan">
        <ul>
          <li>
            Email {business.supportEmail} from your account&apos;s email address and ask us to cancel. We act within 2 working days.
          </li>
          <li>Outside India you can also cancel from the billing portal: Settings, then Billing &amp; invoices.</li>
          <li>In India you can also revoke the AutoPay mandate in your UPI app or with your bank.</li>
          <li>You won&apos;t be charged again. Ask us at least 2 working days before your renewal date.</li>
          <li>You can change between Gold and Platinum yourself in Settings at any time.</li>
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
