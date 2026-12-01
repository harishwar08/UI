"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ease } from "../../motion";
import { IconButton } from "../../ui/Button";

/**
 * The reference's side sheet (Configure tool, Add MCP tools): the page dims and blurs, and a
 * rounded white card slides in from the right edge, floating 0.375rem off the window.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "w-[37.125rem]",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="rf-app fixed inset-0 z-[80]">
          <motion.div
            className="absolute inset-0 bg-[#1b1b18]/35 backdrop-blur-[0.1875rem]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={ease.soft}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className={`absolute bottom-1.5 right-1.5 top-1.5 flex max-w-[calc(100vw-0.75rem)] flex-col rounded-2xl bg-rf-card shadow-rf-dialog ${width}`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-rf-line px-4 pb-3 pt-3.5">
              <div className="min-w-0">
                <h2 className="text-[1rem] font-semibold tracking-[-0.01em]">{title}</h2>
                {description && <p className="mt-0.5 text-[0.8125rem] text-rf-ink-2">{description}</p>}
              </div>
              <IconButton label="Close" onClick={onClose} className="-mr-1 size-7">
                <X className="size-4" />
              </IconButton>
            </div>
            <div className="rf-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 px-4 pb-4 pt-2">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
