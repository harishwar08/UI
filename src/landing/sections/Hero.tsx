import type { CSSProperties } from "react";

import { SiteNav } from "@/landing/sections/SiteNav";
import { Badge } from "@/landing/ui/Badge";
import { SIGNAL } from "@/landing/ui/signal";
import { TryActions } from "@/landing/ui/TryActions";

/**
 * Each line's signal takes `seconds` to run its length and rest; `offset` staggers them, so no two
 * lines pulse in step. The durations follow the lines' lengths, so every signal moves at about the same speed.
 */
const CIRCUIT_PATHS = [
  { d: "M0 40H150a12 12 0 0 1 12 12v40a12 12 0 0 0 12 12h60a12 12 0 0 1 12 12v36a12 12 0 0 0 12 12H420", opacity: 0.5, seconds: 7, offset: 0 },
  { d: "M40 120h70a12 12 0 0 1 12 12v40a12 12 0 0 0 12 12h80a12 12 0 0 1 12 12v40a12 12 0 0 1-12 12h-40a12 12 0 0 0-12 12v60", opacity: 0.4, seconds: 5.5, offset: 2.2 },
  { d: "M110 0v60a12 12 0 0 0 12 12h100a12 12 0 0 1 12 12v40", opacity: 0.3, seconds: 4, offset: 1.1 },
  { d: "M0 260h190a12 12 0 0 0 12-12v-24a12 12 0 0 1 12-12h70", opacity: 0.35, seconds: 4.5, offset: 3.4 },
];

/**
 * Circuit tracery flanking the hero, with signals running along it from the edge of the page toward
 * the headline (.lp-circuit-tail and -head in globals.css; still for reduced motion). Pure ornament, so it goes on
 * screens too narrow for it.
 */
function CircuitLines({ side }: { side: "left" | "right" }) {
  const glow = `lp-circuit-glow-${side}`;
  return (
    <svg
      viewBox="0 0 420 340"
      fill="none"
      className={`pointer-events-none absolute top-[380px] hidden h-auto w-[min(32vw,420px)] min-[901px]:block ${side === "left" ? "left-0" : "right-0 -scale-x-100"}`}
      aria-hidden
    >
      <defs>
        {/* User-space units: a straight line's bounding box has no height, which would clip the glow away. */}
        <filter id={glow} filterUnits="userSpaceOnUse" x="-20" y="-20" width="460" height="380">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {CIRCUIT_PATHS.map((p) => (
        <path key={p.d} d={p.d} stroke="#fff" strokeOpacity={p.opacity * 0.55} />
      ))}
      <g filter={`url(#${glow})`} stroke="#fff" strokeLinecap="round">
        {CIRCUIT_PATHS.map((p) => (
          <g
            key={p.d}
            // Negative delays start each signal partway along, so the lines are alive from the first frame.
            style={{ "--signal-seconds": `${p.seconds}s`, "--signal-delay": `${-(p.offset + (side === "right" ? 1.6 : 0))}s` } as CSSProperties}
          >
            {SIGNAL.map((part) => (
              <path
                key={part.className}
                d={p.d}
                pathLength={1}
                strokeWidth={part.width}
                strokeOpacity={part.opacity}
                strokeDasharray={`${part.dash} 2`}
                strokeDashoffset={part.dash}
                className={part.className}
              />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}

export function Hero({ calls }: { calls: boolean }) {
  return (
    <section id="top" className="relative bg-(image:--lp-hero-bg) px-(--lp-gutter) pt-4">
      <CircuitLines side="left" />
      <CircuitLines side="right" />

      <SiteNav calls={calls} />

      <div className="relative mx-auto max-w-[1200px] pt-[clamp(44px,9vw,96px)] text-center text-white">
        <Badge variant="onHero">
          Voice AI for Indian languages
        </Badge>
        <h1 className="mt-[22px] font-(family-name:--font-inter-tight) text-[clamp(32px,4.6vw,68px)] font-medium leading-[1.08] tracking-[-0.045em]">
          {/* The space keeps the words apart once the break is hidden on phones. */}
          AI voice agents that <br className="max-[720px]:hidden" />
          speak to your customers 24/7.
        </h1>
        {/* Its last lines sit where the blue turns pale, so a soft shadow keeps the white words legible. */}
        <p className="mx-auto mt-5 max-w-[640px] text-pretty text-[clamp(16px,1.5vw,21px)] leading-[1.6] text-white [text-shadow:0_1px_2px_rgb(10_40_120/0.45),0_0_16px_rgb(10_40_120/0.3)]">
          Answer every call, qualify every lead and book every appointment in Telugu and every other Indian language,
          with an agent that replies in under a second and never puts anyone on hold.
        </p>
      </div>

      <div className="relative mx-auto mt-[clamp(28px,4vw,40px)] flex max-w-[900px] items-center gap-4">
        {/* Gradient rules either side of the buttons; no room for them on a phone. */}
        <div className="h-px flex-1 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.7))] max-[720px]:hidden" />
        <div className="flex flex-wrap justify-center gap-3 max-[720px]:flex-1">
          <TryActions calls={calls} />
        </div>
        <div className="h-px flex-1 bg-[linear-gradient(90deg,rgb(255_255_255/0.7),transparent)] max-[720px]:hidden" />
      </div>

      <div className="h-[clamp(88px,20vw,240px)]" />
    </section>
  );
}
