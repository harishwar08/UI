"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

import { cn } from "../../ui/cn";

/**
 * The reference's tables: a quiet grey header row, then rows that tint on hover; no outer box.
 * `cols` is the grid template shared by the header and every row.
 */
export function TableHead({ cols, children }: { cols: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-4 border-b border-rf-line px-3 pb-2 text-[0.75rem] text-rf-muted" style={{ gridTemplateColumns: cols }}>
      {children}
    </div>
  );
}

export function TableRow({ cols, children, onClick, index = 0 }: { cols: string; children: ReactNode; onClick?: () => void; index?: number }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.28, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
      className={cn("group grid items-center gap-4 rounded-xl px-3 py-2.5 text-[0.7813rem] transition-colors duration-150 hover:bg-rf-tile", onClick && "cursor-pointer")}
      style={{ gridTemplateColumns: cols }}
    >
      {children}
    </motion.div>
  );
}

const TONES = {
  good: "bg-rf-good-soft text-rf-good",
  warn: "bg-rf-warn-soft text-rf-warn",
  bad: "bg-rf-bad-soft text-rf-bad",
  brand: "bg-rf-brand-soft text-rf-brand",
  muted: "bg-rf-pill text-rf-muted",
} as const;

export type Tone = keyof typeof TONES;

/** A small rounded status label with a dot ("Live", "Paused", "KYC in progress"). */
export function StatusPill({ tone, children, pulse = false }: { tone: Tone; children: ReactNode; pulse?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.7188rem] font-medium", TONES[tone])}>
      <span className="relative flex size-1.5">
        {pulse && <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />}
        <span className="relative size-1.5 rounded-full bg-current" />
      </span>
      {children}
    </span>
  );
}

/** The step dialogs' footer: "Step 1 of 3" at the left, Cancel and the next action at the right. */
export function StepFooter({ step, of, children }: { step: number; of: number; children: ReactNode }) {
  return (
    <div className="flex w-full items-center justify-between gap-2 pt-1">
      <span className="text-[0.75rem] text-rf-muted">
        Step {step} of {of}
      </span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
