"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { ease } from "../motion";

type Tone = "success" | "error" | "info";
type ToastItem = { id: number; message: string; tone: Tone };

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => undefined);

const SHOW_MS = 3200;

/** "Changes saved", "Version committed successfully", "Connection failed": a small card at the bottom right. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (message: string, tone: Tone = "success") => {
      const id = Date.now() + Math.random();
      setItems((all) => [...all.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), SHOW_MS);
    },
    [dismiss],
  );
  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="rf-app pointer-events-none fixed bottom-4 right-4 z-[90] flex flex-col items-end gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 12, transition: ease.fast }}
              transition={ease.soft}
              className="pointer-events-auto flex min-w-[13.75rem] items-center gap-2 rounded-xl border border-rf-line bg-rf-card py-2 pl-3 pr-2 text-[0.7813rem] shadow-rf-pop"
            >
              {item.tone === "error" ? (
                <CircleAlert className="size-4 text-rf-bad" />
              ) : (
                <CheckCircle2 className={item.tone === "success" ? "size-4 text-rf-good" : "size-4 text-rf-brand"} />
              )}
              <span className="flex-1 text-rf-ink-2">{item.message}</span>
              <button type="button" aria-label="Dismiss" onClick={() => dismiss(item.id)} className="rounded-full p-1 text-rf-subtle hover:bg-rf-pill hover:text-rf-ink">
                <X className="size-3" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
