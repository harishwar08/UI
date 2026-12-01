import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, List, Section } from "@/components/legal/LegalPage";
import { COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `Refunds and cancellations · ${SITE_NAME}`,
  description: `When ${SITE_NAME} refunds a payment for credits, how to ask, and how credits are delivered.`,
};

// A first draft, written from how credits work on 24 Oct 2026. Not legal advice: the owner of the
// business decides the refund rules, and a lawyer should read it before relying on it.
export default function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellations" updated="25 October 2026">
      <p>
        {SITE_NAME} is prepaid: you buy credits, and calls use them. This page explains when {COMPANY_NAME} refunds a
        payment and how credits reach your account. See <Link href="/pricing">pricing</Link> for what credits buy.
      </p>

      <Section title="How credits are delivered">
        <p>
          Credits are digital and are added to your {SITE_NAME} account as soon as your payment goes through, usually within
          a minute. You&rsquo;ll see them in Usage &amp; credits in your dashboard, with a receipt for the payment. Nothing is
          shipped. If a payment went through but the credits haven&rsquo;t appeared within an hour, write to us with the
          payment reference from Razorpay&rsquo;s email.
        </p>
      </Section>

      <Section title="Cancelling">
        <p>
          There&rsquo;s no subscription to cancel. Every payment for credits is a one-off: nothing renews or charges you on
          its own, and you can stop using {SITE_NAME} at any time.
        </p>
      </Section>

      <Section title="When we refund">
        <p>Credits you&rsquo;ve paid for aren&rsquo;t refundable once they&rsquo;re in your account, except when:</p>
        <List>
          <li>you were charged twice for the same purchase;</li>
          <li>money left your account but the credits never arrived;</li>
          <li>we couldn&rsquo;t provide the service you paid for because of a fault on our side;</li>
          <li>the law requires a refund.</li>
        </List>
        <p>
          If a call was charged wrongly, for example one nobody answered, we put the credits back into your account instead.
          Free credits, such as those for signing up, have no cash value and are never refunded.
        </p>
      </Section>

      <Section title="How to ask">
        <p>
          Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a> within 30 days of the payment, from the email you signed up
          with, with the receipt number (it starts with RF-) and what went wrong. We reply within 3 working days. An approved
          refund goes back to the way you paid, and your bank or card usually shows it within 5 to 7 working days.
        </p>
      </Section>
    </LegalPage>
  );
}
