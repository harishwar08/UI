"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ease, pop } from "../motion";
import { cn } from "./cn";
import { IconButton } from "./Button";

/**
 * The reference's dialog: the page dims and blurs behind a white card with soft corners that
 * scales up into place. Esc and the backdrop close it; focus moves into it and back after.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "max-w-[28.75rem]",
  hideClose = false,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  width?: string;
  hideClose?: boolean;
  className?: string;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const focusTimer = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>("input, textarea, select, button:not([data-close])");
      (first ?? panel.current)?.focus();
    }, 30);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(focusTimer);
      before?.focus?.();
    };
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="rf-app fixed inset-0 z-[80] flex items-center justify-center p-4">
          <motion.div
            className="absolute inset-0 bg-[#1b1b18]/35 backdrop-blur-[0.1875rem]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={ease.soft}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            variants={pop}
            initial="hidden"
            animate="show"
            exit="exit"
            className={cn("relative flex max-h-[calc(100vh-2rem)] w-full flex-col rounded-2xl bg-rf-card shadow-rf-dialog outline-none", width, className)}
          >
            {(title || !hideClose) && (
              <div className="flex items-start justify-between gap-4 px-5 pt-4">
                <div className="min-w-0">
                  {title && <h2 id={titleId} className="text-[0.9375rem] font-semibold tracking-[-0.01em]">{title}</h2>}
                  {description && <p className="mt-0.5 text-[0.7813rem] text-rf-muted">{description}</p>}
                </div>
                {!hideClose && (
                  <IconButton label="Close" data-close onClick={onClose} className="-mr-2 -mt-1 size-7">
                    <X className="size-4" />
                  </IconButton>
                )}
              </div>
            )}
            <div className="rf-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-3">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 px-5 pb-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
