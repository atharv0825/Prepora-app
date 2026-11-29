import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { business } from "@/lib/business";

export const metadata: Metadata = { title: "Contact us · Prepora" };

export default function ContactPage() {
  return (
    <LegalPage title="Contact us">
      <Section title="Support">
        <p>Questions about your account, payments, refunds or your data: we reply within 2 working days.</p>
        <ul>
          <li>Email: {business.supportEmail}</li>
          <li>Phone: {business.supportPhone}</li>
        </ul>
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
