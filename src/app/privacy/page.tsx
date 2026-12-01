import type { Metadata } from "next";

import { LegalPage, List, Section } from "@/components/legal/LegalPage";
import { COMPANY_NAME, CONTACT, SITE_NAME } from "@/landing/content";

export const metadata: Metadata = {
  title: `Privacy policy · ${SITE_NAME}`,
  description: `How ${SITE_NAME} handles personal data: accounts, the people businesses call, and visitors to the website.`,
};

// A first draft, written from what the product does on 28 Oct 2026. Not legal advice: have a lawyer
// read it before relying on it, and update it when the product starts keeping something new.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="28 October 2026">
      <p>
        {SITE_NAME} is a service of {COMPANY_NAME} (&ldquo;we&rdquo;, &ldquo;us&rdquo;), based in Hyderabad, India. Businesses
        use it to build AI voice agents that call their leads and customers and answer their calls. This policy explains
        what personal data we handle on our website, in the {SITE_NAME} dashboard, on the enquiry forms we host for
        businesses and in the calls their agents make and answer, and what you can ask us to do with it.
      </p>

      <Section title="Two roles">
        <p>
          <strong>If you have a {SITE_NAME} account,</strong> we decide how your account data is used, so for that data we
          are the data fiduciary under India&rsquo;s Digital Personal Data Protection Act, 2023.
        </p>
        <p>
          <strong>If a business that uses {SITE_NAME} called you, you called it, or you filled in its enquiry form,</strong> that business
          decides why and how your data is used. We process it on the business&rsquo;s behalf and only on its instructions,
          and its own privacy notice applies. Requests about that data are best sent to the business; if you write to us
          instead, we&rsquo;ll pass them on.
        </p>
      </Section>

      <Section title="What we collect">
        <p>
          <strong>From account holders</strong>
        </p>
        <List>
          <li>
            Your name, email address and password (kept only as a one-way hash by our sign-in provider), or your name and
            email from Google if you sign in with Google.
          </li>
          <li>Your business&rsquo;s details: its name, phone number, address, GST number and time zone.</li>
          <li>
            What you put into your agents: scripts, instructions, documents you upload, pronunciations, settings and your
            do-not-call list.
          </li>
          <li>
            The services you choose to connect, such as your own phone number, WhatsApp (through AiSensy), Google Calendar
            or Meta lead ads, and the passwords and keys that connect them, which we store encrypted.
          </li>
          <li>Your credit balance and usage, and technical logs such as when requests were made and what went wrong.</li>
        </List>

        <p>
          <strong>From people who talk to a business&rsquo;s agent, or send its enquiry form</strong>
        </p>
        <List>
          <li>
            Your name, phone number (including the number you call from, if you ring a business whose agent answers its
            calls), email address if the form asks for it, what you&rsquo;re enquiring about, the ad or link that brought
            you to the form, and a one-way hash of your IP address that we use to stop spam.
          </li>
          <li>
            The call itself: a recording, a written transcript with an English translation, and what the AI notes from it,
            such as whether you&rsquo;re interested, a time to call you back or an appointment you asked for.
          </li>
          <li>WhatsApp messages the agent sends you, if the business has turned WhatsApp follow-ups on.</li>
        </List>

        <p>
          <strong>From visitors to our website</strong>
        </p>
        <List>
          <li>
            If you ask for a demo call: the phone number you enter (only after you tick the box to agree), the demo agent
            you chose and a one-way hash of your IP address, used to limit how many demo calls one person can ask for. The
            demo call may be recorded.
          </li>
          <li>
            If you ask us to set {SITE_NAME} up for your business: your name, mobile number, email address if you give
            one, your business&rsquo;s name and type, what you&rsquo;d like the agent to do and any notes you add, and a
            one-way hash of your IP address, used to limit repeat requests. We use them only to contact you about the
            setup.
          </li>
          <li>
            If you talk to Priya, the assistant on our website: what you say is turned into text and answered as you speak.
            We don&rsquo;t store the audio or the conversation.
          </li>
        </List>
      </Section>

      <Section title="How we use it">
        <List>
          <li>
            To run the service: placing and answering calls, showing leads and calls in the business&rsquo;s dashboard,
            calling back at the time someone asked for, and sending the WhatsApp messages and calendar invites a business
            has turned on.
          </li>
          <li>To send account emails, such as confirming your email address or resetting your password.</li>
          <li>To keep the service safe: stopping spam and abuse, limiting requests, and finding and fixing problems.</li>
          <li>
            To suggest improvements to a business&rsquo;s agent, from that business&rsquo;s own calls. We don&rsquo;t use
            one business&rsquo;s calls for another business&rsquo;s agents.
          </li>
        </List>
        <p>We don&rsquo;t sell personal data, and we don&rsquo;t use it for advertising.</p>
      </Section>

      <Section title="Who processes it for us">
        <p>We use these service providers to run {SITE_NAME}. Each gets only what it needs for its part:</p>
        <List>
          <li>Supabase: our database, file storage (including call recordings) and sign-in.</li>
          <li>Vercel: hosting for the website and the dashboard.</li>
          <li>
            Cartesia: the voices agents speak with, and for agents that run on Cartesia, placing and answering their calls,
            recordings and transcripts.
          </li>
          <li>Vobiz: Indian phone numbers and connecting the calls.</li>
          <li>
            LiveKit: connecting the calls that run on our own voice engine, including the demo calls on our website and
            talking to an agent in your browser.
          </li>
          <li>
            Google Cloud (Gemini): the AI that holds the conversation on calls that run on our own voice engine, reads
            calls, drafts suggestions and powers Priya.
          </li>
          <li>Groq: a backup for that AI when Gemini is unavailable.</li>
          <li>Sarvam: turning speech into text, on calls that run on our own voice engine and when you talk to Priya.</li>
          <li>Resend: account emails.</li>
          <li>AiSensy and Meta&rsquo;s WhatsApp platform: WhatsApp messages, when a business turns them on.</li>
          <li>Google: Google sign-in and Google Calendar, when you use them.</li>
          <li>Meta: lead ads, when a business connects them.</li>
        </List>
        <p>
          Our database and file storage are in Mumbai, India. Some of these providers store or process data outside India,
          including in the United States and Japan. We may
          also share data when the law requires it, for example under a valid order from a court or government authority.
        </p>
      </Section>

      <Section title="How long we keep it">
        <List>
          <li>
            Account data, and the leads and calls in an account, are kept while the account is open. A business can ask us
            to delete particular leads or calls at any time.
          </li>
          <li>
            When an account is closed, we delete its business, leads, calls and documents within 30 days, apart from
            records the law requires us to keep, such as tax records. Until the dashboard has its own button for this,
            write to us at <a href={`mailto:${CONTACT}`}>{CONTACT}</a> to close your account.
          </li>
          <li>
            Demo call requests are kept only as long as we need them to run the demos and stop misuse, and you can ask us
            to delete yours at any time.
          </li>
          <li>Setup requests are kept while we follow them up, and you can ask us to delete yours at any time.</li>
        </List>
      </Section>

      <Section title="Your rights">
        <p>You can ask us to:</p>
        <List>
          <li>tell you what personal data we hold about you and who we&rsquo;ve shared it with;</li>
          <li>correct, complete, update or delete it;</li>
          <li>
            stop using data you gave us with your consent, such as your number for a demo call (this stops what we do next,
            not what was already done);
          </li>
          <li>let someone you nominate use these rights for you if you die or can&rsquo;t act yourself.</li>
        </List>
        <p>
          <strong>To stop a business&rsquo;s calls,</strong> tell its agent or the business that you don&rsquo;t want any
          more calls. The business can put your number on its do-not-call list, which stops every call from that business
          on {SITE_NAME}. You can also write to us and we&rsquo;ll pass the request on.
        </p>
        <p>
          If you aren&rsquo;t happy with how we&rsquo;ve handled a request or complaint, you can take it to the Data
          Protection Board of India.
        </p>
      </Section>

      <Section title="Keeping it safe">
        <p>
          Data travels to and from {SITE_NAME} encrypted, each business can see only its own data, and the keys for
          connected services are stored encrypted. We look at a business&rsquo;s data only to support it or to keep the
          service safe. No system is perfectly secure; if a breach affects your data, we&rsquo;ll tell you and the Data
          Protection Board as the law requires.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          We use only cookies that keep you signed in or remember choices you make in the dashboard, such as a banner you
          closed, and your browser&rsquo;s storage for preferences such as light or dark mode. We don&rsquo;t use
          advertising or analytics cookies.
        </p>
      </Section>

      <Section title="Children">
        <p>
          {SITE_NAME} is a service for businesses and isn&rsquo;t meant for anyone under 18. We don&rsquo;t knowingly
          collect children&rsquo;s data for our own use.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          When this policy changes, we&rsquo;ll post the new version here with a new date. If a change matters for how
          your data is used, we&rsquo;ll also email account holders before it takes effect.
        </p>
      </Section>

      <Section title="Contact and complaints">
        <p>
          For questions, requests or complaints about personal data, write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>{" "}
          with &ldquo;Privacy&rdquo; in the subject. We&rsquo;ll reply within 30 days.
        </p>
      </Section>
    </LegalPage>
  );
}
