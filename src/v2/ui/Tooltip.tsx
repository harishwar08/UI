"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ease } from "../motion";

type Point = { x: number; y: number };

/**
 * The reference's black pill tooltip: fades in beside its trigger on hover or keyboard focus and
 * fades out in ~150 ms. It renders on top of the page (a portal at a fixed point), so a scrolling
 * or clipped parent such as the sidebar never cuts it off. `disabled` keeps the trigger, no tip.
 */
export function Tooltip({
  label,
  side = "right",
  disabled = false,
  className = "relative inline-flex",
  children,
}: {
  label: string;
  side?: "right" | "bottom";
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<Point | null>(null);
  const [mounted, setMounted] = useState(false);
  const id = useId();

  useEffect(() => setMounted(true), []);
  const shown = at !== null && !disabled;

  function show() {
    const box = ref.current?.getBoundingClientRect();
    if (disabled || !box) return;
    setAt(side === "right" ? { x: box.right + 10, y: box.top + box.height / 2 } : { x: box.left + box.width / 2, y: box.bottom + 8 });
  }

  const place = side === "right" ? "-translate-y-1/2" : "-translate-x-1/2";
  const from = side === "right" ? { x: -4 } : { y: -4 };

  return (
    <span
      ref={ref}
      className={className}
      onPointerEnter={show}
      onPointerLeave={() => setAt(null)}
      onFocus={show}
      onBlur={() => setAt(null)}
      aria-describedby={shown ? id : undefined}
    >
      {children}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {shown && at && (
              <motion.span
                id={id}
                role="tooltip"
                initial={{ opacity: 0, ...from }}
                animate={{ opacity: 1, x: 0, y: 0 }}
                exit={{ opacity: 0 }}
                transition={ease.fast}
                style={{ left: at.x, top: at.y }}
                className={`pointer-events-none fixed z-[100] whitespace-nowrap rounded-full bg-rf-ink px-2.5 py-1 text-[0.7188rem] font-medium text-white shadow-rf-pop ${place}`}
              >
                {label}
              </motion.span>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </span>
  );
}
