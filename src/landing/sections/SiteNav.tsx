"use client";

import Link from "next/link";
import { useState } from "react";

import { SITE_NAME } from "@/landing/content";
import { DemoCallButton } from "@/landing/demo-call/DemoCallDialog";
import { BRAND_BUTTON } from "@/landing/ui/buttons";
import { LogoMark } from "@/landing/ui/LogoMark";
import { TalkToAgentButton } from "@/landing/voice-guide/VoiceGuide";

const LINKS = [
  { href: "#demos", label: "Demos" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#use-cases", label: "Use cases" },
  { href: "#how", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

// Below lg the links and buttons fold behind the menu button, as rows with 48px thumb targets.
const MENU_GROUP = "basis-full flex-col border-t border-[rgb(10_40_120/0.1)] mt-3.5 pt-3.5 lg:flex lg:basis-auto lg:flex-row lg:border-0 lg:m-0 lg:p-0";
const MENU_ROW = "flex min-h-12 items-center px-1.5 lg:min-h-0 lg:px-0";
const NAV_LINK = "whitespace-nowrap text-(--lp-text) transition-opacity hover:opacity-70";

/**
 * The white pill header on the hero. On phones and tablets it stays one row, with the menu behind
 * a button, instead of stacking into a card that pushes the hero off the screen.
 */
export function SiteNav({ calls }: { calls: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <header
      // Choosing anything in the open menu closes it; the menu button itself is the exception.
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a, button:not([aria-controls])")) setOpen(false);
      }}
      className="relative z-[5] mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-3 rounded-[22px] bg-[linear-gradient(180deg,#fff,#f1f5fd)] py-2.5 pl-4 pr-2.5 shadow-[0_10px_30px_rgb(10_40_120/0.18)] lg:justify-between lg:gap-5 lg:rounded-full lg:py-3 lg:pl-[26px] lg:pr-3"
    >
      <a
        href="#top"
        className="group mr-auto flex min-h-11 items-center gap-2.5 font-(family-name:--font-inter-tight) text-[19px] font-semibold tracking-[-0.02em] text-(--lp-text) transition-opacity hover:opacity-95 sm:text-[22px] lg:mr-0"
      >
        <LogoMark className="group-hover:scale-110 group-hover:shadow-[0_0_14px_rgb(31_78_240/0.45)]" />
        {SITE_NAME}
      </a>

      <button
        type="button"
        aria-expanded={open}
        aria-controls="site-nav-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((v) => !v)}
        className="grid h-11 w-11 flex-none cursor-pointer place-items-center rounded-[14px] border border-[rgb(10_40_120/0.14)] bg-white/70 text-(--lp-text) lg:hidden"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          {open ? <path d="M5 5l14 14M19 5 5 19" /> : <path d="M3 7h18M3 12h18M3 17h18" />}
        </svg>
      </button>

      <nav id="site-nav-menu" aria-label="Main" className={`${open ? "flex" : "hidden"} ${MENU_GROUP} gap-0.5 text-base font-medium lg:flex-wrap lg:gap-[34px]`}>
        {LINKS.map((link) => (
          <a key={link.href} href={link.href} className={`${MENU_ROW} ${NAV_LINK}`}>
            {link.label}
          </a>
        ))}
      </nav>

      <div className={`${open ? "flex" : "hidden"} ${MENU_GROUP} items-stretch gap-3 lg:items-center lg:gap-[22px]`}>
        <Link href="/login" className={`${MENU_ROW} ${NAV_LINK} text-base font-medium`}>
          Log in
        </Link>
        {calls ? (
          <DemoCallButton className={BRAND_BUTTON}>
            Get a call <span className="text-sm" aria-hidden>›</span>
          </DemoCallButton>
        ) : (
          <TalkToAgentButton className={BRAND_BUTTON}>
            Talk to Priya <span className="text-sm" aria-hidden>›</span>
          </TalkToAgentButton>
        )}
      </div>
    </header>
  );
}
