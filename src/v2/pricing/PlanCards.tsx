"use client";

import { Check, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { rise } from "../motion";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import type { PlanCard } from "./data";
import { PlanArt } from "./PlanArt";

const CARD_W = "17.5rem";
const GAP = 10;

function Card({ plan, tier, current, onAction }: { plan: PlanCard; tier: number; current: boolean; onAction: (plan: PlanCard) => void }) {
  const body = (
    <div className={cn("flex h-full flex-col overflow-hidden bg-rf-card", current ? "rounded-[0.75rem]" : "rounded-[0.875rem] border border-rf-line")}>
      <PlanArt tier={tier} />
      <div className="flex flex-1 flex-col px-[1.125rem] pb-5 pt-5">
        <div className="flex items-center gap-2">
          <h3 className="text-[1.125rem] font-medium tracking-[-0.01em] text-rf-ink">{plan.name}</h3>
          {current && (
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-rf-tile px-2 text-[0.75rem] text-rf-ink-2">
              <Sparkles className="size-3" /> Current plan
            </span>
          )}
        </div>
        <p className="mt-1 min-h-[2.625rem] text-[0.875rem] leading-[1.45] text-rf-ink-2">{plan.blurb}</p>
        <p className="mt-5 flex items-baseline gap-1 text-rf-ink">
          <span className={cn("tracking-[-0.02em]", plan.price ? "text-[1.625rem] font-medium" : "text-[1.625rem]")}>{plan.price ?? "No monthly fee"}</span>
          {plan.priceNote && <span className="text-[0.875rem] text-rf-muted">{plan.priceNote}</span>}
        </p>
        <Button variant={current ? "secondary" : "primary"} size="lg" onClick={() => onAction(plan)} className="mt-4 h-9 w-full text-[0.875rem]">
          {plan.cta}
        </Button>
        <div className="mt-5 border-t border-rf-line pt-4">
          <p className="text-[0.875rem] text-rf-ink-2">{plan.includesTitle}</p>
          <ul className="mt-2.5 space-y-2">
            {plan.includes.map((item) => (
              <li key={item} className="flex gap-2.5 text-[0.8438rem] leading-[1.45] text-rf-ink-2">
                <Check className="mt-[0.1875rem] size-3.5 shrink-0 text-rf-muted" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative shrink-0 snap-start pt-3" style={{ width: CARD_W }}>
      {plan.badge && (
        <span
          className={cn(
            "absolute right-2.5 top-0 z-10 inline-flex h-6 items-center rounded-full px-2.5 text-[0.75rem]",
            plan.badge.tone === "brand" ? "bg-rf-brand-soft text-rf-brand" : "bg-rf-tile text-rf-ink",
          )}
        >
          {plan.badge.label}
        </span>
      )}
      {current ? (
        // The current plan's border is a gradient, as the reference's; in RepeatFree blues.
        <div className="h-full rounded-[0.875rem] bg-[linear-gradient(160deg,#1d4fd8,#6b8ff2_55%,#1d4fd8)] p-[0.125rem]">{body}</div>
      ) : (
        body
      )}
    </div>
  );
}

/** The plans, side by side, scrolled with the chevrons at either end (the reference's carousel). */
export function PlanCards({ plans, currentId, onAction }: { plans: PlanCard[]; currentId: PlanCard["id"]; onAction: (plan: PlanCard) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () => setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // Step by one card as rendered (its width is in rem, so it follows the UI scale).
  const scroll = (dir: 1 | -1) => {
    const card = track.current?.firstElementChild;
    const step = (card instanceof HTMLElement ? card.offsetWidth : 0) + GAP;
    track.current?.scrollBy({ left: dir * step, behavior: "smooth" });
  };
  const arrow = "absolute top-1/2 z-20 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border border-rf-line bg-rf-card text-rf-ink-2 shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-opacity duration-150 hover:bg-rf-tile disabled:opacity-40";

  return (
    <div className="relative px-5">
      <button type="button" aria-label="Previous plans" onClick={() => scroll(-1)} disabled={edges.start} className={cn(arrow, "left-0")}>
        <ChevronLeft className="size-3.5" />
      </button>
      <div ref={track} className="flex snap-x snap-mandatory gap-[0.625rem] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {plans.map((plan, i) => (
          <motion.div key={plan.id} variants={rise} initial="hidden" animate="show" custom={i} className="flex">
            <Card plan={plan} tier={i} current={plan.id === currentId} onAction={onAction} />
          </motion.div>
        ))}
      </div>
      <button type="button" aria-label="Next plans" onClick={() => scroll(1)} disabled={edges.end} className={cn(arrow, "right-0")}>
        <ChevronRight className="size-3.5" />
      </button>
    </div>
  );
}
