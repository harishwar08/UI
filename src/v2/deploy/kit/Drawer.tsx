"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ease } from "../../motion";
import { IconButton } from "../../ui/Button";
import { cn } from "../../ui/cn";

/** A sheet that slides in from the right over a dimmed page: details, code and file lists. */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  actions,
  children,
  width = "max-w-[35rem]",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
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
          <motion.div className="absolute inset-0 bg-[#1b1b18]/25 backdrop-blur-[0.125rem]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.soft} onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%", transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className={cn("absolute inset-y-2 right-2 flex w-[calc(100%-1rem)] flex-col rounded-2xl bg-rf-card shadow-rf-dialog", width)}
          >
            <header className="flex items-start gap-3 border-b border-rf-line px-5 py-4">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[0.9375rem] font-semibold tracking-[-0.01em]">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[0.7813rem] text-rf-muted">{subtitle}</p>}
              </div>
              {actions}
              <IconButton label="Close" onClick={onClose} className="-mr-1.5 size-7">
                <X className="size-4" />
              </IconButton>
            </header>
            <div className="rf-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
