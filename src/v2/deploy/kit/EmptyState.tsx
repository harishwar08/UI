"use client";

import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { rise } from "../../motion";

/**
 * The reference's first-run state: a mark in the middle of the page, a title, one line under it
 * and two pills (a quiet one and the black action). The pixel-art marks become a RepeatFree tile.
 */
export function EmptyState({ icon: Icon, title, text, actions }: { icon: LucideIcon; title: string; text: string; actions?: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col items-center justify-center px-6 pt-[14vh] text-center">
      <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="relative mb-12">
        <span aria-hidden className="absolute inset-0 -z-10 scale-150 rounded-full bg-rf-brand-softer blur-2xl" />
        <span className="relative grid size-[4.5rem] place-items-center rounded-[1.375rem] border border-rf-brand/10 bg-gradient-to-br from-rf-brand-soft to-white text-rf-brand shadow-[0_8px_24px_-12px_rgb(29_79_216/0.45)]">
          <span aria-hidden className="absolute inset-[0.375rem] rounded-[1.0625rem] bg-[radial-gradient(rgb(29_79_216/0.12)_1px,transparent_1px)] [background-size:6px_0.375rem]" />
          <Icon className="relative size-8" strokeWidth={1.7} />
        </span>
      </motion.div>
      <motion.h2 variants={rise} initial="hidden" animate="show" custom={1} className="text-[1.25rem] font-medium tracking-[-0.01em]">
        {title}
      </motion.h2>
      <motion.p variants={rise} initial="hidden" animate="show" custom={2} className="mt-2 max-w-[28.75rem] text-[0.8438rem] text-rf-muted">
        {text}
      </motion.p>
      {actions && (
        <motion.div variants={rise} initial="hidden" animate="show" custom={3} className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {actions}
        </motion.div>
      )}
    </div>
  );
}
