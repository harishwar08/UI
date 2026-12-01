import type { ReactNode } from "react";

import { DEMOS, GUIDE_NAME, LIVE_CALLS } from "@/landing/content";
import { DEMO_AGENTS, DEMO_CALL_SECONDS, DEMO_CALLER_ID } from "@/landing/demo-call/agents";
import { DemoCallButton } from "@/landing/demo-call/DemoCallDialog";
import { LiveCallVideo } from "@/landing/sections/LiveCallVideo";
import { RecordedCall } from "@/landing/sections/RecordedCall";
import { Badge } from "@/landing/ui/Badge";
import { BRAND_BUTTON } from "@/landing/ui/buttons";
import { PhoneIcon } from "@/landing/ui/icons";
import { OrbLayers } from "@/components/voice/VoiceOrb";
import { TalkToAgentButton } from "@/landing/voice-guide/VoiceGuide";

const GRID = "grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]";

/** The two ways to try an agent yourself, in the theme's video-card frame: artwork, a label, words, a button. */
function TryCard({
  art,
  tag,
  corner,
  title,
  description,
  action,
}: {
  art: ReactNode;
  tag: string;
  corner?: string;
  title: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <article className="flex flex-col rounded-[22px] bg-white p-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="relative h-[clamp(220px,22vw,290px)] overflow-hidden rounded-2xl">
        {art}
        <div className="pointer-events-none absolute left-3 top-3 whitespace-nowrap rounded-full bg-white/90 px-2.5 py-1 text-[13px] font-medium">
          {tag}
        </div>
        {corner ? (
          <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-[rgb(11_11_18/0.6)] px-[9px] py-[3px] text-xs tabular-nums text-white">
            {corner}
          </div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col items-start px-2.5 pb-3 pt-5">
        <h3 className="text-[19px] font-medium tracking-[-0.01em]">{title}</h3>
        <p className="mt-2 max-w-[56ch] text-[15px] leading-[1.6] text-(--lp-muted)">{description}</p>
        <div className="mt-auto pt-5">{action}</div>
      </div>
    </article>
  );
}

/** An incoming call from one of our agents, over a blue gradient, with the businesses you can pick. */
function IncomingCallArt() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[linear-gradient(160deg,#1b52d6_0%,#3e7fe0_45%,#9fc9f0_100%)] p-6" aria-hidden>
      <div className="w-[min(100%,300px)] rounded-[20px] bg-white p-4 shadow-[0_18px_40px_rgb(10_40_120/0.28)]">
        <div className="flex items-center gap-3">
          <span className="relative grid h-11 w-11 flex-none place-items-center rounded-full bg-(--lp-brand) text-white">
            <span className="absolute inset-0 animate-ping rounded-full bg-(--lp-brand) opacity-30 motion-reduce:animate-none" />
            <PhoneIcon className="relative h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] text-(--lp-faint)">Incoming call · {DEMO_CALLER_ID}</div>
            <div className="truncate text-base font-medium">
              {GUIDE_NAME}, {DEMO_AGENTS[0]?.business}
            </div>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {DEMO_AGENTS.map((agent) => (
            <span key={agent.id} className="rounded-full bg-(--lp-brand-tint) px-2.5 py-1 text-xs font-medium text-(--lp-brand)">
              {agent.title}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Priya's orb, the same one as in her corner widget, over the sky gradient. */
function PriyaArt() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-(image:--lp-cta-gradient) p-6" aria-hidden>
      <span className="relative h-[112px] w-[112px] overflow-hidden rounded-full shadow-[0_16px_36px_-10px_var(--lp-orb-shadow)]">
        <OrbLayers />
      </span>
      <span className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[13px] font-medium text-(--lp-text) shadow-[0_6px_20px_rgb(10_40_120/0.18)]">
        <span className="h-2 w-2 rounded-full bg-(--lp-live-strong)" />
        Live · Telugu, English, Hindi
      </span>
    </div>
  );
}

/** The two calls filmed in one take: what they prove beside the videos, or above them on narrower screens. */
function FilmedLive() {
  return (
    <article className="grid items-center gap-2.5 rounded-[22px] bg-white p-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="px-2.5 pb-2 pt-4 lg:py-6 lg:pl-[clamp(12px,2.4vw,36px)] lg:pr-4">
        <span className="inline-flex items-center gap-2 rounded-full bg-(--lp-brand-tint) px-3 py-1.5 text-[13px] font-medium text-(--lp-brand)">
          <span className="relative h-2 w-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-(--lp-live-strong) opacity-50 motion-reduce:animate-none" />
            <span className="absolute inset-0 rounded-full bg-(--lp-live-strong)" />
          </span>
          Filmed live · One take
        </span>
        <h3 className="mt-4 text-balance font-(family-name:--font-inter-tight) text-[clamp(26px,2.6vw,36px)] font-medium leading-[1.12] tracking-[-0.035em]">
          Real calls with our agent. No cuts, no gaps taken out.
        </h3>
        <p className="mt-4 max-w-[52ch] text-[15px] leading-[1.65] text-(--lp-muted)">
          Two people take a call from our agent on an ordinary phone, filmed from the first hello to the last word. Nothing
          is edited: the wait before each reply is exactly how long the agent took.
        </p>
        <ul className="mt-5 flex flex-col gap-2 text-[15px] text-(--lp-text-soft)">
          {["Filmed start to finish in one take", "No cuts, no pauses trimmed", "Captions show who is speaking"].map((fact) => (
            <li key={fact} className="flex items-center gap-2.5">
              <span className="grid h-5 w-5 flex-none place-items-center rounded-full bg-(--lp-brand-tint) text-(--lp-brand)" aria-hidden>
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                </svg>
              </span>
              {fact}
            </li>
          ))}
        </ul>
      </div>

      {/* Side by side from small tablets up; on phones a row to swipe, the second video peeking in. */}
      <div className="-mx-2.5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-2.5 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {LIVE_CALLS.map((call) => (
          <div key={call.src} className="w-[72vw] max-w-[300px] flex-none snap-center sm:w-[clamp(240px,30vw,300px)] lg:w-[clamp(240px,21vw,300px)]">
            <LiveCallVideo call={call} />
          </div>
        ))}
      </div>
    </article>
  );
}

export function Demos({ calls }: { calls: boolean }) {
  return (
    <section id="demos" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(24px,5vw,40px)]">
      <div className="mx-auto max-w-[860px] text-center">
        <Badge>Voice Agent Demos</Badge>
        <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
          Don&apos;t take our word for it. Hear the conversation.
        </h2>
        <p className="mx-auto mt-5 max-w-[640px] text-[clamp(16px,1.6vw,18px)] leading-[1.65] text-(--lp-body)">
          Watch real calls filmed in one take,{" "}
          {calls ? `get a call from one of our agents, talk to ${GUIDE_NAME} right here,` : `talk to ${GUIDE_NAME} right here,`} or
          press play on calls recorded as they happened.
        </p>
      </div>

      <div className="mt-[clamp(34px,6vw,64px)] flex flex-col gap-2.5 rounded-[30px] bg-(--lp-wash) p-[clamp(6px,1.4vw,10px)]">
        <FilmedLive />

        <div className={GRID}>
          {/* Demo calls need LiveKit configured; Priya is always there. */}
          {calls ? (
            <TryCard
              art={<IncomingCallArt />}
              tag="Phone call · Free"
              corner={`${Math.floor(DEMO_CALL_SECONDS / 60)}:${String(DEMO_CALL_SECONDS % 60).padStart(2, "0")}`}
              title="Get a call from our agent"
              description="Pick a business, enter your number, and our agent rings you within seconds. Play the customer: the first minute is free."
              action={
                <DemoCallButton className={BRAND_BUTTON}>
                  Get a call <span className="text-sm" aria-hidden>›</span>
                </DemoCallButton>
              }
            />
          ) : null}
          <TryCard
            art={<PriyaArt />}
            tag="In your browser · Voice or text"
            title={`Talk to ${GUIDE_NAME}, live`}
            description={`Speak or type to ${GUIDE_NAME} right here, in Telugu, English or Hindi, and ask her anything about our agents. How she sounds is the demo.`}
            action={
              <TalkToAgentButton className={BRAND_BUTTON}>
                Talk to {GUIDE_NAME} <span className="text-sm" aria-hidden>›</span>
              </TalkToAgentButton>
            }
          />
        </div>

        <div className={GRID}>
          {DEMOS.map((demo, i) => (
            <RecordedCall key={demo.title} demo={demo} seed={i * 7} />
          ))}
        </div>
      </div>
    </section>
  );
}
