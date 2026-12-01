import { CAPABILITIES } from "@/landing/content";
import { DemoCallButton } from "@/landing/demo-call/DemoCallDialog";
import { Badge } from "@/landing/ui/Badge";
import { BRAND_BUTTON } from "@/landing/ui/buttons";
import { TalkToAgentButton } from "@/landing/voice-guide/VoiceGuide";

export function Capabilities({ calls }: { calls: boolean }) {
  return (
    <section id="capabilities" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(76px,11vw,160px)]">
      <div className="flex flex-wrap items-end justify-between gap-[30px]">
        <div className="max-w-[820px]">
          <Badge>Capabilities</Badge>
          <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
            One voice agent. Endless possibilities.
          </h2>
        </div>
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

      {/* Four equal cards: four across on a desktop, two on a tablet, one on a phone. */}
      <ul className="mt-[clamp(40px,6vw,72px)] grid gap-[clamp(14px,1.6vw,20px)] [grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))]">
        {CAPABILITIES.map((capability, i) => (
          <li key={capability.title} className="flex flex-col gap-3.5 rounded-[14px] border border-(--lp-line) bg-white p-[clamp(22px,2.6vw,30px)]">
            <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-lg bg-(--lp-brand) text-xs font-semibold text-white" aria-hidden>
              {`0${i + 1}`}
            </span>
            <h3 className="text-balance text-[clamp(18px,1.5vw,20px)] font-medium leading-[1.3] tracking-[-0.01em]">{capability.title}</h3>
            <p className="text-base leading-[1.6] text-(--lp-body)">{capability.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
