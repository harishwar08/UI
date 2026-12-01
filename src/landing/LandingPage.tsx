import { Inter, Inter_Tight } from "next/font/google";

import { CONTACT } from "@/landing/content";
import { DEMO_AGENTS, DEMO_CALL_SECONDS, DEMO_CALLER_ID } from "@/landing/demo-call/agents";
import { DemoCallDialog } from "@/landing/demo-call/DemoCallDialog";
import { demoCallsConfigured } from "@/landing/demo-call/dispatch";
import { Capabilities } from "@/landing/sections/Capabilities";
import { Demos } from "@/landing/sections/Demos";
import { Faq } from "@/landing/sections/Faq";
import { FinalCta } from "@/landing/sections/FinalCta";
import { Hero } from "@/landing/sections/Hero";
import { HowItWorks } from "@/landing/sections/HowItWorks";
import { Pricing } from "@/landing/sections/Pricing";
import { SetupOffer } from "@/landing/sections/SetupOffer";
import { SignupBar } from "@/landing/sections/SignupBar";
import { SiteFooter } from "@/landing/sections/SiteFooter";
import { UseCases } from "@/landing/sections/UseCases";
import { SetupRequestDialog } from "@/landing/setup-request/SetupRequestDialog";
import theme from "@/landing/theme/landing-theme.module.css";
import { canHear, canSpeak } from "@/landing/voice-guide/speech";
import { VoiceGuide } from "@/landing/voice-guide/VoiceGuide";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"] });

/** The headings' face; sections read it as --font-inter-tight. */
const interTight = Inter_Tight({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-inter-tight" });

/** Only the card fields go to the browser, not the agents' prompts. */
const DEMO_CALL = {
  agents: DEMO_AGENTS.map(({ id, title, business, summary, tryThis }) => ({
    id,
    title,
    business,
    summary,
    tryThis,
  })),
  callerId: DEMO_CALLER_ID,
  seconds: DEMO_CALL_SECONDS,
  contact: CONTACT,
};

export function LandingPage() {
  // Demo calls need Cartesia and its number configured. Without them the "Get a call" buttons give way to talking to Priya.
  const calls = demoCallsConfigured();

  return (
    // data-landing-root keeps the app's dark mode (src/app/globals.css) off this page, which is light only.
    <div
      className={`${inter.className} ${interTight.variable} ${theme.root} min-h-screen overflow-x-clip bg-white text-(--lp-text) antialiased`}
      data-landing-root=""
    >
      <SignupBar />
      <Hero calls={calls} />
      <Demos calls={calls} />
      <Capabilities calls={calls} />
      <UseCases />
      <HowItWorks />
      <Pricing />
      <SetupOffer />
      <Faq />
      <FinalCta calls={calls} />
      <SiteFooter calls={calls} />

      {/* What the "Get a call" buttons open; the calls themselves need the voice-agent worker running. */}
      {calls ? <DemoCallDialog {...DEMO_CALL} /> : null}
      <SetupRequestDialog />
      <VoiceGuide voiceReady={canHear() && canSpeak()} />
    </div>
  );
}
