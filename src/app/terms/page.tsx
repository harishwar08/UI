import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, List, Section } from "@/components/legal/LegalPage";
import { CALLING_HOURS } from "@/lib/leads/calling-hours";
import { COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `Terms of service · ${SITE_NAME}`,
  description: `The terms for using ${SITE_NAME}, and what businesses agree to when their agents call people.`,
};

// A first draft, written from what the product does on 24 Oct 2026. Not legal advice: have a lawyer
// read it before relying on it.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="28 October 2026">
      <p>
        These terms are an agreement between you and {COMPANY_NAME} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) for using{" "}
        {SITE_NAME}. By creating an account or using the service, you accept them. If you use {SITE_NAME} for a business,
        you confirm that you can agree to these terms for it, and &ldquo;you&rdquo; means that business.
      </p>

      <Section title="The service">
        <p>
          {SITE_NAME} lets you build AI voice agents that call your leads and customers, answer their questions from what
          you teach them, and report each call&rsquo;s result in your dashboard. We keep improving it, so features can
          change. Some are new and may not always work as expected.
        </p>
      </Section>

      <Section title="Your account">
        <List>
          <li>You must be at least 18 and give us accurate details.</li>
          <li>Keep your password safe. You&rsquo;re responsible for what happens in your account.</li>
          <li>
            Tell us straight away at <a href={`mailto:${CONTACT}`}>{CONTACT}</a> if you think someone else is using it.
          </li>
        </List>
      </Section>

      <Section title="Calling people: your responsibilities">
        <p>Your agents call people on your behalf, so you&rsquo;re responsible for those calls. You agree to:</p>
        <List>
          <li>
            call only people who asked you to, for example by sending your enquiry form or asking for a callback, or who
            have otherwise agreed to hear from you, and only about what they asked about or agreed to;
          </li>
          <li>
            follow the law on calls, messages and personal data, including TRAI&rsquo;s rules on commercial communications
            and the Do Not Disturb register, the Digital Personal Data Protection Act, 2023, any rules for your sector,
            and the law of any other country you call;
          </li>
          <li>
            give the people you call your own privacy notice (Meta lead ads, for example, require a link to it), and tell
            them that calls may be recorded where the law requires it;
          </li>
          <li>
            stop calling anyone who asks you to, by adding their number to your do-not-call list in Settings;
          </li>
          <li>not set up an agent to deny that it&rsquo;s an AI when someone sincerely asks.</li>
        </List>
        <p>
          Campaigns and callbacks ring only from {CALLING_HOURS.text} in your business&rsquo;s time zone. A lead&rsquo;s
          first call rings as soon as they send your form, because they&rsquo;ve just asked for it.
        </p>
      </Section>

      <Section title="What you mustn't do">
        <List>
          <li>Make spam calls, or harass, threaten or mislead anyone, including when collecting a debt.</li>
          <li>
            Commit fraud, or pretend to be another person, business or government body, or ask people for OTPs, passwords,
            card numbers or bank details on a call.
          </li>
          <li>Use an agent for emergencies, or for medical, legal or financial advice that people will rely on.</li>
          <li>Upload content you don&rsquo;t have the right to use, or anything unlawful.</li>
          <li>
            Try to break, overload or get around the limits of the service, copy it, or resell it without our written
            agreement.
          </li>
        </List>
      </Section>

      <Section title="Your content and your customers' data">
        <p>
          You own your scripts, documents, recordings and leads. You let us store and process them, and send them to the
          providers listed in our <Link href="/privacy">privacy policy</Link>, only to run {SITE_NAME} for you. For the
          personal data of the people your agents call, you are the data fiduciary and we process it on your instructions.
        </p>
      </Section>

      <Section title="Credits and payment">
        <p>
          Calls and test calls use credits, at the rates on our <Link href="/pricing">pricing page</Link> and in your
          dashboard. You can buy credits as often as you like, and each purchase adds to your balance. Credits can only be
          used for calls on {SITE_NAME}; they can&rsquo;t be withdrawn as cash or moved to another account. Free credits,
          such as those for signing up, have no cash value. We&rsquo;ll tell you before we change
          our rates. Credits you&rsquo;ve paid for aren&rsquo;t
          refundable except as our <Link href="/refunds">refund policy</Link> sets out. Prices are in Indian rupees; while{" "}
          {COMPANY_NAME} isn&rsquo;t registered for GST, no GST is charged.
        </p>
      </Section>

      <Section title="Other services">
        <p>
          {SITE_NAME} relies on other companies for phone numbers, voice, AI and messaging, and on the services you connect
          yourself, such as WhatsApp, Google and Meta. Their own terms also apply to those services. We aren&rsquo;t
          responsible for their outages or for changes they make, such as a WhatsApp template being rejected.
        </p>
        <p>
          If you connect your own phone number, you must have the right to use it, and your phone provider&rsquo;s terms
          and charges apply to it.
        </p>
      </Section>

      <Section title="AI makes mistakes">
        <p>
          Agents can mishear, misunderstand or say something wrong. Test your agent before it calls anyone, and check its
          calls in your dashboard. You&rsquo;re responsible for what you teach it and for decisions you make from its
          notes.
        </p>
      </Section>

      <Section title="Suspending and closing accounts">
        <p>
          You can stop using {SITE_NAME} at any time, and ask us to close your account. We can suspend or close an account
          that breaks these terms or the law, puts other people or the service at risk, or hasn&rsquo;t paid what it owes.
          Where we reasonably can, we&rsquo;ll tell you first and give you a chance to put things right.
        </p>
      </Section>

      <Section title="Our promises and their limits">
        <p>
          We provide {SITE_NAME} as it is and as available. We don&rsquo;t promise that every call will connect, that the
          service will never be interrupted, or that your leads will buy from you.
        </p>
        <p>
          As far as the law allows, we aren&rsquo;t liable for indirect losses or lost profits, and our total liability
          for any claim is limited to what you paid us in the three months before it. You&rsquo;ll cover us against
          claims that come from the calls and messages you make through {SITE_NAME}, your content, or your breaking
          these terms or the law.
        </p>
      </Section>

      <Section title="Changes to these terms">
        <p>
          When these terms change, we&rsquo;ll post the new version here with a new date, and email you about changes
          that matter before they take effect. Using {SITE_NAME} after that means you accept them.
        </p>
      </Section>

      <Section title="Law and disputes">
        <p>
          These terms are governed by the laws of India. The courts in Hyderabad, Telangana, have exclusive jurisdiction
          over any dispute about them.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about these terms: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </Section>
    </LegalPage>
  );
}
