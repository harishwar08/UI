import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, List, Section } from "@/components/legal/LegalPage";
import { BLOCK_SECONDS, PLANS, PLANS_ON_SALE, SIGNUP_CREDITS, VOICE_PRICES } from "@/lib/billing/plans";
import { CALLING_HOURS } from "@/lib/leads/calling-hours";
import { ADDRESS, COMPANY_NAME, CONTACT, LANGUAGES, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `About · ${SITE_NAME}`,
  description: `What ${SITE_NAME} does, who it's for, how its calls and credits work, and who runs it.`,
};

export default function AboutPage() {
  return (
    <LegalPage title={`About ${SITE_NAME}`} updated="25 October 2026">
      <p>
        {SITE_NAME} is software for Indian businesses that get enquiries online. When someone fills in a business&rsquo;s
        ad form or enquiry form, an AI voice agent the business set up calls them back within moments, answers their
        questions in their language, and books a visit or a call with the business&rsquo;s team. The business sees every
        call, its transcript and what was agreed in its dashboard.
      </p>

      <Section title="Who uses it">
        <p>
          Small and growing businesses that can&rsquo;t call every enquiry back quickly: real estate, coaching institutes,
          hospitals and clinics, car dealerships, loans and insurance, and more. Each business signs up on this website,
          builds its own agent, and tests it before it goes live.
        </p>
      </Section>

      <Section title="How the calls work">
        <List>
          <li>
            A business may only have its agent call people who asked it to get in touch, for example by sending its
            enquiry form or asking for a callback, and only about what they asked about. Our{" "}
            <Link href="/terms">terms</Link> require this.
          </li>
          <li>Calls go out only from {CALLING_HOURS.text}, India time.</li>
          <li>
            When someone asks not to be called again, the business adds their number to its do-not-call list, and that
            number is never called again.
          </li>
          <li>Agents speak {LANGUAGES.slice(0, -1).join(", ")} and {LANGUAGES.at(-1)}.</li>
        </List>
      </Section>

      <Section title="How payment works">
        <p>
          {SITE_NAME} is prepaid. A new business gets {SIGNUP_CREDITS} free credits to try it. After that it buys credits,
          one credit for every rupee,{" "}
          {PLANS_ON_SALE ? `as a plan (${PLANS.map((p) => `${p.name} ₹${p.priceRupees.toLocaleString("en-IN")}`).join(", ")}) or any amount` : "in any amount"}{" "}
          from ₹49, and can buy again whenever it likes. Talk time costs {VOICE_PRICES}, billed in {BLOCK_SECONDS}-second
          blocks; ringing and unanswered calls are free. Credits can only be used for calls on{" "}
          {SITE_NAME}. They can&rsquo;t be withdrawn as cash or moved to another account. Payments are taken securely by
          Razorpay. See <Link href="/pricing">pricing</Link> and our <Link href="/refunds">refund policy</Link>.
        </p>
      </Section>

      <Section title="Who we are">
        <p>
          {SITE_NAME} is run by {COMPANY_NAME}, {ADDRESS}. Reach us at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, or see{" "}
          <Link href="/contact">contact us</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
