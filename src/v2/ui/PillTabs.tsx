"use client";

import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { spring } from "../motion";
import { cn } from "./cn";

export type PillTab<T extends string> = { value: T; label: ReactNode; badge?: ReactNode };

/**
 * Grey pill filter tabs ("All · Collections · Reminder", "Input variables · Output variables"):
 * the active tab's grey pill slides to the one picked.
 */
export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
  framed = false,
}: {
  tabs: PillTab<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  // Framed: the tabs sit in a light grey track (the editor's segmented controls).
  framed?: boolean;
}) {
  const layoutId = useId();
  return (
    <div role="tablist" className={cn("inline-flex items-center gap-0.5", framed && "rounded-full bg-rf-tile p-0.5", className)}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              "relative inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[0.7813rem] font-medium transition-colors duration-150",
              active ? "text-rf-ink" : "text-rf-ink-2 hover:text-rf-ink",
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={spring.pill}
                className={cn("absolute inset-0 rounded-full", framed ? "bg-rf-card shadow-[0_1px_2px_rgb(0_0_0/0.06)]" : "bg-rf-pill")}
              />
            )}
            <span className="relative">{tab.label}</span>
            {tab.badge && <span className="relative">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Underlined tabs (dialog steps, the template preview's About/Configurations, analytics tabs). */
export function LineTabs<T extends string>({
  tabs,
  value,
  onChange,
  stretch = false,
  className,
}: {
  tabs: PillTab<T>[];
  value: T;
  onChange?: (value: T) => void;
  stretch?: boolean;
  className?: string;
}) {
  const layoutId = useId();
  return (
    <div role="tablist" className={cn("flex items-end border-b border-rf-line", stretch ? "w-full" : "gap-5", className)}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={!onChange}
            onClick={() => onChange?.(tab.value)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 pb-2.5 pt-1 text-[0.7813rem] font-medium transition-colors duration-150 disabled:cursor-default",
              stretch && "flex-1",
              active ? "text-rf-ink" : "text-rf-muted hover:text-rf-ink",
            )}
          >
            {tab.label}
            {tab.badge}
            {active && <motion.span layoutId={layoutId} transition={spring.pill} className="absolute inset-x-0 -bottom-px h-[0.125rem] rounded-full bg-rf-ink" />}
          </button>
        );
      })}
    </div>
  );
}
