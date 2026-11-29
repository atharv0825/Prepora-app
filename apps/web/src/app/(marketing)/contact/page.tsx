import type { Metadata } from "next";
import { buttonVariants } from "@prepora/ui/components/button";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";

export const metadata: Metadata = { title: "Contact us · Prepora" };

// An email to support, with the questions already filled in: no phone number is published.
const callBack = `mailto:${business.supportEmail}?subject=${encodeURIComponent("Call back request")}&body=${encodeURIComponent(
  ["Name:", "Phone number (with country code):", "Best time to call:", "What it's about:"].join("\r\n"),
)}`;

export default function ContactPage() {
  return (
    <LegalPage title="Contact us">
      <Section title="Support">
        <p>Questions about your account, payments, refunds or your data: we reply within 2 working days.</p>
        <ul>
          <li>Email: {business.supportEmail}</li>
        </ul>
      </Section>
      <Section title="Request a call back">
        <p>Prefer to talk? Send us your number and a good time to call, and we&apos;ll ring you within 2 working days.</p>
        <a href={callBack} className={buttonVariants({ variant: "outline", className: "self-start" })}>
          Request a call back
        </a>
      </Section>
      <Section title="Business details">
        <p>
          {business.legalName}
          <br />
          {business.address}
        </p>
      </Section>
    </LegalPage>
  );
}
