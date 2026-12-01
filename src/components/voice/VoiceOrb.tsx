import type { RefObject } from "react";

/**
 * The glowing orb that stands for a voice agent: Priya on the landing page (src/landing/voice-guide/)
 * and the agent in the Studio's Talk in browser. Its colours are the --lp-orb-* tokens, which
 * globals.css sets for every page and the landing theme sets again, the same.
 */

/** The orb's gradients and slow swirl, without the swelling with the voice. Also drawn on the landing page's "Talk to Priya" card. */
export function OrbLayers() {
  return (
    <>
      <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_55%,var(--lp-orb-1)_0%,var(--lp-orb-2)_55%,var(--lp-orb-3)_100%)]" />
      <span className="guide-orb-swirl absolute -inset-[20%] bg-[conic-gradient(from_0deg,var(--lp-orb-swirl-1),transparent_30%,var(--lp-orb-swirl-2)_50%,transparent_70%,var(--lp-orb-swirl-3))] blur-[10px]" />
      <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_26%,oklch(1_0_0/0.75)_0%,oklch(1_0_0/0)_42%)]" />
    </>
  );
}

/**
 * The orb at full size. It swells with `--level` (0 to 1), which the caller sets on `orbRef` every frame
 * from whoever is talking; `live` speeds the swirl up and `thinking` makes it breathe.
 */
export function VoiceOrb({ orbRef, live, thinking }: { orbRef: RefObject<HTMLDivElement | null>; live: boolean; thinking: boolean }) {
  return (
    <div ref={orbRef} className="h-[104px] w-[104px] transition-transform duration-75 [transform:scale(calc(1+var(--level,0)*0.28))]">
      <div
        className={`relative h-full w-full overflow-hidden rounded-full shadow-[0_16px_36px_-10px_var(--lp-orb-shadow)] ${thinking ? "guide-orb-thinking" : ""} ${
          live ? "guide-orb-live" : ""
        }`}
      >
        <OrbLayers />
      </div>
    </div>
  );
}
