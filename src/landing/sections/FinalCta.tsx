import { GUIDE_NAME } from "@/landing/content";
import { Badge } from "@/landing/ui/Badge";
import { TryActions } from "@/landing/ui/TryActions";

/** A glimpse of the dashboard. Illustration only, so screen readers skip it. */
const PREVIEW_STATS = [
  { label: "Calls answered", value: "128" },
  { label: "Appointments booked", value: "34" },
  { label: "Leads qualified", value: "21" },
];

export function FinalCta({ calls }: { calls: boolean }) {
  return (
    <section id="cta" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(72px,10vw,140px)]">
      <div className="relative overflow-hidden rounded-[32px] bg-(image:--lp-cta-gradient) px-[clamp(16px,4vw,24px)] pt-[clamp(46px,7vw,80px)] text-center">
        <Badge variant="solid">Hear it for yourself</Badge>
        <h2 className="mx-auto mt-[22px] max-w-[820px] text-balance font-(family-name:--font-inter-tight) text-[clamp(34px,4.6vw,64px)] font-medium leading-[1.08] tracking-[-0.045em] text-white [text-shadow:0_2px_20px_rgb(20_60_150/0.25)]">
          Ready to hear what your voice agent can do?
        </h2>
        <div className="mt-[clamp(24px,3vw,32px)] flex flex-wrap justify-center gap-3">
          <TryActions calls={calls} />
        </div>

        <div
          className="mx-auto mt-[clamp(40px,6vw,64px)] max-w-[1000px] rounded-t-[24px] bg-white/35 px-2.5 pt-2.5 [mask-image:linear-gradient(180deg,#000_45%,transparent_100%)]"
          aria-hidden
        >
          <div className="rounded-t-2xl bg-white px-[clamp(16px,4vw,28px)] pb-[60px] pt-[22px] text-left">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-[15px] font-semibold">Today&apos;s calls</div>
              <div className="rounded-full bg-(--lp-brand-tint) px-2.5 py-1 text-[13px] font-semibold text-(--lp-brand)">
                {GUIDE_NAME} · Online
              </div>
            </div>
            <div className="mt-5 grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))]">
              {PREVIEW_STATS.map((stat) => (
                <div key={stat.label} className="rounded-[14px] border border-(--lp-line) p-[clamp(14px,3vw,18px)]">
                  <div className="text-[13px] text-(--lp-faint)">{stat.label}</div>
                  <div className="mt-1.5 font-(family-name:--font-inter-tight) text-[clamp(26px,3.4vw,32px)] font-medium tracking-[-0.03em]">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
