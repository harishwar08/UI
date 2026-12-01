import type { CSSProperties } from "react";

import { COMPANY_NAME, SITE_NAME } from "@/landing/content";
import { LogoMark } from "@/landing/ui/LogoMark";
import { SIGNAL } from "@/landing/ui/signal";

/**
 * The page's last word, handed over to Enviguide in its own colours: a black panel like the hero of
 * enviguide.com, holding one sentence that starts with the product and finishes in the company's name.
 * The name is set as wide as the panel (container units, so it fits at every width) in Enviguide's
 * lime, fading into the black. A lime signal runs along the rule between them, as white ones run
 * along the hero's circuit lines.
 */
export function CompanySignOff() {
  return (
    <div className="mt-[clamp(48px,7vw,96px)] overflow-hidden rounded-[clamp(20px,3vw,32px)] bg-(--lp-company-ink) bg-[radial-gradient(ellipse_70%_55%_at_50%_120%,rgb(154_251_0/0.16),transparent)] px-[clamp(20px,4vw,56px)] pt-[clamp(26px,4vw,48px)]">
      <p className="@container">
        <span className="flex items-center gap-2.5 text-[clamp(15px,1.5vw,19px)] text-white/75">
          <LogoMark />
          <span>
            <span className="font-semibold text-white">{SITE_NAME}</span> is one of many products from
          </span>
        </span>

        {/* Stretched to the rule's width: only the line's length scales, and the 2px height keeps the strokes at 1.5 and 2px. */}
        <span className="relative mt-[clamp(14px,2vw,22px)] block h-px bg-white/15" aria-hidden>
          <svg
            viewBox="0 0 100 2"
            preserveAspectRatio="none"
            fill="none"
            className="absolute inset-x-0 top-1/2 h-[2px] w-full -translate-y-1/2 overflow-visible [filter:drop-shadow(0_0_4px_rgb(154_251_0/0.8))]"
          >
            <g stroke="var(--lp-company)" style={{ "--signal-seconds": "7s" } as CSSProperties}>
              {SIGNAL.map((part) => (
                <path
                  key={part.className}
                  d="M0 1H100"
                  pathLength={1}
                  strokeWidth={part.width}
                  strokeOpacity={part.opacity}
                  strokeDasharray={`${part.dash} 2`}
                  strokeDashoffset={part.dash}
                  className={part.className}
                />
              ))}
            </g>
          </svg>
        </span>

        <span className="block whitespace-nowrap bg-[linear-gradient(180deg,var(--lp-company)_35%,rgb(154_251_0/0.5)_72%,rgb(154_251_0/0)_100%)] bg-clip-text pb-[0.12em] pt-[0.06em] font-(family-name:--font-inter-tight) text-[length:25cqw] font-semibold leading-[0.9] tracking-[-0.055em] text-transparent">
          {COMPANY_NAME}
        </span>
      </p>
    </div>
  );
}
