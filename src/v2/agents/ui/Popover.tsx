"use client";

import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

import { ease } from "../../motion";
import { cn } from "../../ui/cn";

/**
 * A floating card under its trigger (menus, dropdown lists): fades and drops 0.25rem into place,
 * closes on outside click or Esc.
 */
export function Popover({
  open,
  onClose,
  trigger,
  children,
  align = "left",
  className,
}: {
  open: boolean;
  onClose: () => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <div ref={box} className="relative inline-flex">
      {trigger}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -2, transition: ease.fast }}
            transition={ease.fast}
            className={cn(
              "absolute top-full z-50 mt-1.5 min-w-[11.25rem] origin-top rounded-xl border border-rf-line bg-rf-card p-1 shadow-rf-pop",
              align === "right" ? "right-0" : "left-0",
              className,
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** One row of a menu: icon, label, an optional tick or hint. */
export function MenuItem({
  icon,
  children,
  onClick,
  checked,
  danger,
  hint,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  checked?: boolean;
  danger?: boolean;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors duration-100",
        danger ? "text-rf-bad hover:bg-rf-bad-soft" : "text-rf-ink-2 hover:bg-rf-tile-hover hover:text-rf-ink",
      )}
    >
      {icon && <span className="flex size-4 items-center justify-center text-rf-muted [&>svg]:size-[0.9375rem]">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="text-[0.7188rem] text-rf-subtle">{hint}</span>}
      {checked && <Check className="size-3.5 text-rf-ink" />}
    </button>
  );
}

export function MenuDivider() {
  return <div className="my-1 h-px bg-rf-line" />;
}
