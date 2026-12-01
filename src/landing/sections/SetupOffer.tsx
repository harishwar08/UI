import { SetupRequestButton } from "@/landing/setup-request/SetupRequestDialog";
import { Badge } from "@/landing/ui/Badge";
import { BRAND_BUTTON } from "@/landing/ui/buttons";

const POINTS = ["We build and train the agent on your business", "We test it with you before it goes live", "A special discount on your setup"];

/** The offer under the plans: we set it up for you. The button opens the setup request form. */
export function SetupOffer() {
  return (
    <section id="setup" className="mx-auto max-w-[1330px] px-(--lp-gutter) pt-[clamp(56px,8vw,110px)]">
      <div className="flex flex-col gap-8 rounded-[28px] border border-(--lp-line) bg-(--lp-brand-tint) p-[clamp(24px,4vw,48px)] lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-[640px]">
          <Badge variant="solid">Done for you</Badge>
          <h2 className="mt-5 text-balance font-(family-name:--font-inter-tight) text-[clamp(28px,3.4vw,44px)] font-medium leading-[1.1] tracking-[-0.04em]">
            Want this in your business?
          </h2>
          <p className="mt-3 text-pretty text-[clamp(16px,1.6vw,18px)] leading-[1.6] text-(--lp-body)">
            Contact us for setup and a special discount.
          </p>
          <ul className="mt-5 flex flex-col gap-2.5 text-[15px] leading-[1.5] text-(--lp-body)">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-2.5">
                <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-(--lp-brand)" />
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col items-start gap-3 lg:items-center">
          <SetupRequestButton className={BRAND_BUTTON}>
            Contact us <span className="text-sm" aria-hidden>›</span>
          </SetupRequestButton>
        </div>
      </div>
    </section>
  );
}
