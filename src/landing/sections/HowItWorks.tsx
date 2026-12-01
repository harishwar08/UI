import { STEPS } from "@/landing/content";
import { Badge } from "@/landing/ui/Badge";

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(76px,11vw,160px)]">
      {/* A dark card: the theme's empty photo slot under its dark wash. */}
      <div className="relative overflow-hidden rounded-[30px] bg-[linear-gradient(180deg,rgb(20_22_28/0.55),rgb(20_22_28/0.85)),linear-gradient(135deg,#e9edf5_0%,#dbe4f5_100%)] px-[clamp(18px,4vw,40px)] pb-[clamp(24px,4vw,48px)] pt-[clamp(56px,9vw,110px)]">
        <div className="mx-auto max-w-[820px] text-center text-white">
          <Badge variant="onDark">From Conversation to Action</Badge>
          <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.4vw,60px)] font-medium leading-[1.08] tracking-[-0.045em]">
            Every conversation should move something forward.
          </h2>
        </div>

        <ol className="mt-[clamp(40px,7vw,80px)] grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))]">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-[22px] border border-white/18 bg-white/10 p-[clamp(20px,4vw,28px)] text-white backdrop-blur-[10px]">
              <div className="text-sm font-semibold text-[#9fbaff]">{`0${i + 1}`}</div>
              <h3 className="mt-[clamp(24px,5vw,40px)] text-[clamp(19px,2vw,21px)] font-medium tracking-[-0.01em]">{step.title}</h3>
              <p className="mt-2.5 text-[15px] leading-[1.6] text-white/82">{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
