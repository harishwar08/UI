import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { SIGNUPS_OPEN } from "@/lib/auth/signups";
import { CONTACT } from "@/landing/content";
import { DEMO_AGENTS } from "@/landing/demo-call/agents";
import { DemoCallButton } from "@/landing/demo-call/DemoCallDialog";
import { CompanySignOff } from "@/landing/sections/CompanySignOff";
import { SetupRequestButton } from "@/landing/setup-request/SetupRequestDialog";
import { CompanyName } from "@/landing/ui/CompanyName";
import { TalkToAgentButton } from "@/landing/voice-guide/VoiceGuide";

// Bare 20px text rows on a desktop; on touch screens they get a thumb-sized target.
const ROW =
  "cursor-pointer text-left transition-opacity hover:opacity-70 max-[900px]:inline-flex max-[900px]:min-h-11 max-[900px]:items-center";
const LINK = `${ROW} text-(--lp-text-soft) hover:text-(--lp-text-soft)`;
const ACCENT_LINK = `${ROW} text-(--lp-brand) hover:text-(--lp-brand)`;
const DARK_BUTTON =
  "block w-full cursor-pointer rounded-full bg-[linear-gradient(180deg,#2e3040,#15161d)] px-5 py-3.5 text-center text-base font-semibold text-white hover:text-white";

function Column({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-[clamp(2px,1.6vw,18px)] text-[17px]">
      <div className="text-[15px] font-semibold tracking-[0.08em]">{heading}</div>
      {children}
    </div>
  );
}

export function SiteFooter({ calls }: { calls: boolean }) {
  return (
    // The bottom padding lets the sign-off scroll clear of Priya's button in the corner.
    <footer className="mx-auto max-w-[1600px] px-[clamp(18px,4vw,40px)] pb-24 pt-[clamp(68px,9vw,120px)]">
      <div className="grid gap-[clamp(30px,5vw,48px)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        <Column heading="PRODUCT">
          <a href="#demos" className={ACCENT_LINK}>
            Demos
          </a>
          <a href="#capabilities" className={LINK}>
            Capabilities
          </a>
          <a href="#how" className={LINK}>
            How it works
          </a>
          <TalkToAgentButton className={LINK}>Talk to Priya</TalkToAgentButton>
        </Column>

        {/* Each use case opens the demo call with that business's agent picked. */}
        <Column heading="USE CASES">
          {DEMO_AGENTS.map((agent) =>
            calls ? (
              <DemoCallButton key={agent.id} agent={agent.id} className={LINK}>
                {agent.title}
              </DemoCallButton>
            ) : (
              <a key={agent.id} href="#demos" className={LINK}>
                {agent.title}
              </a>
            ),
          )}
        </Column>

        <Column heading="COMPANY">
          <Link href="/about" className={LINK}>
            About
          </Link>
          <a href="#faq" className={LINK}>
            FAQs
          </a>
          <Link href="/pricing" className={LINK}>
            Pricing
          </Link>
          <Link href="/contact" className={LINK}>
            Contact
          </Link>
          <Link href="/refunds" className={LINK}>
            Refunds
          </Link>
          <Link href="/privacy" className={LINK}>
            Privacy
          </Link>
          <Link href="/terms" className={LINK}>
            Terms
          </Link>
          <Link href="/login" className={LINK}>
            Log in
          </Link>
          {SIGNUPS_OPEN ? (
            <Link href="/signup" className={LINK}>
              Sign up
            </Link>
          ) : null}
        </Column>

        <div className="flex min-w-[min(100%,320px)] flex-col gap-6 rounded-[24px] border border-[#f0f0f2] bg-[#fafafa] p-[clamp(22px,4vw,32px)]">
          <div>
            <div className="text-[19px] font-semibold">Build your own agent</div>
            <p className="mt-2 text-[15px] leading-[1.6] text-(--lp-muted)">
              {SIGNUPS_OPEN ? "Sign up" : "We open your account"}, write what it says, train it on your business and let it call your leads.
            </p>
          </div>
          {SIGNUPS_OPEN ? (
            <Link href="/signup" className={DARK_BUTTON}>
              Create an account
            </Link>
          ) : (
            <SetupRequestButton className={DARK_BUTTON}>Ask for an account</SetupRequestButton>
          )}
        </div>
      </div>

      <div className="mt-[clamp(44px,7vw,80px)] flex flex-wrap items-center justify-between gap-5 border-t border-(--lp-line) pt-[clamp(26px,4vw,40px)] text-[15px] text-(--lp-muted)">
        <span>
          © 2026 <CompanyName /> · Hyderabad
        </span>
        {/* Cartesia's own Startups lockup, as their brand page gives it: never recoloured or stretched. */}
        <a
          href="https://www.cartesia.ai/startups"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-3 text-(--lp-muted) transition-opacity hover:text-(--lp-muted) hover:opacity-70"
        >
          Selected for
          <Image src="/landing/cartesia-startups.svg" alt="Cartesia Startups" width={604} height={62} className="h-5 w-auto" />
        </a>
        <a href={`mailto:${CONTACT}`} className="text-(--lp-muted) transition-opacity hover:text-(--lp-muted) hover:opacity-70">
          {CONTACT}
        </a>
      </div>

      <CompanySignOff />
    </footer>
  );
}
