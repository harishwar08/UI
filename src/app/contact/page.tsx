import type { Metadata } from "next";

import { LegalPage, Section } from "@/components/legal/LegalPage";
import { ADDRESS, COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `Contact · ${SITE_NAME}`,
  description: `How to reach the ${SITE_NAME} team at ${COMPANY_NAME}, for help, billing or anything else.`,
};

export default function ContactPage() {
  return (
    <LegalPage title="Contact us" updated="28 October 2026">
      <p>
        {SITE_NAME} is made by {COMPANY_NAME}, in Hyderabad. Write or call for help with your agents, payments and refunds,
        a demo, or anything else.
      </p>

      <Section title="Email">
        <p>
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. For a payment, include the receipt number (it starts with RF-).
        </p>
      </Section>

      <Section title="Address">
        <p>
          {COMPANY_NAME}, {ADDRESS}.
        </p>
      </Section>
    </LegalPage>
  );
}
