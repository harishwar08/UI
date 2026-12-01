"use client";

import { motion, useReducedMotion } from "motion/react";

// Bar heights at rest, echoing RepeatFree's logo.
const REST = [0.45, 0.85, 0.6, 1, 0.55, 0.75, 0.4];

/** The test-call mark: RepeatFree's sound bars, breathing slowly at rest and dancing on a call. */
export function VoiceBars({ active = false, tone = "brand" }: { active?: boolean; tone?: "brand" | "good" }) {
  const still = useReducedMotion();
  const colour = tone === "brand" ? "bg-rf-brand" : "bg-rf-good";
  return (
    <div className="flex h-16 items-center gap-1.5" aria-hidden>
      {REST.map((h, i) => (
        <motion.span
          key={i}
          className={`w-[0.4375rem] origin-center rounded-full ${colour}`}
          style={{ height: "4rem", opacity: 0.35 + h * 0.65 }}
          initial={{ scaleY: h }}
          animate={
            still
              ? { scaleY: h }
              : active
                ? { scaleY: [h, Math.min(1, h + 0.45), h * 0.4, h] }
                : { scaleY: [h, h * 0.82, h] }
          }
          transition={{ duration: active ? 0.7 + (i % 3) * 0.12 : 2.4, repeat: Infinity, ease: "easeInOut", delay: i * 0.08 }}
        />
      ))}
    </div>
  );
}
