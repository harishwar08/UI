"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ease, pop } from "../motion";
import { cn } from "../ui/cn";
import { NAV, RAIL_PRODUCTS, WHATS_NEW, type NavLink } from "./nav";

type Entry = NavLink & { group: string };

const ENTRIES: Entry[] = [
  ...NAV.flatMap((s) => s.items.map((i) => ({ ...i, group: s.label ?? "Go to" }))),
  ...RAIL_PRODUCTS.slice(1).map((i) => ({ ...i, group: "RepeatFree" })),
  { ...WHATS_NEW, group: "More" },
];

/** Ctrl+K: jump to any page. Arrow keys move, Enter opens, Esc closes. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ENTRIES.filter((e) => e.label.toLowerCase().includes(q) || e.group.toLowerCase().includes(q)) : ENTRIES;
  }, [query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    const t = window.setTimeout(() => input.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    if (entry.external) window.open(entry.href, "_blank", "noopener,noreferrer");
    else router.push(entry.href);
  };

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") onClose();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((i) => Math.min(i + 1, results.length - 1));
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    }
    if (event.key === "Enter") go(results[index]);
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="rf-app fixed inset-0 z-[85] flex items-start justify-center px-4 pt-[14vh]" onKeyDown={onKey}>
          <motion.div className="absolute inset-0 bg-[#1b1b18]/25 backdrop-blur-[0.125rem]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            variants={pop}
            initial="hidden"
            animate="show"
            exit="exit"
            className="relative w-full max-w-[33.75rem] overflow-hidden rounded-2xl bg-rf-card shadow-rf-dialog"
          >
            <div className="flex items-center gap-2.5 border-b border-rf-line px-4">
              <Search className="size-4 text-rf-muted" />
              <input
                ref={input}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIndex(0);
                }}
                placeholder="Search pages…"
                aria-label="Search pages"
                className="h-12 flex-1 bg-transparent text-[0.875rem] outline-none placeholder:text-rf-subtle"
              />
              <kbd className="rounded-md border border-rf-line px-1.5 py-0.5 font-sans text-[0.6563rem] text-rf-muted">Esc</kbd>
            </div>
            <ul className="rf-scroll max-h-[21.25rem] overflow-y-auto p-1.5" role="listbox">
              {results.length === 0 && <li className="px-3 py-6 text-center text-[0.8125rem] text-rf-muted">Nothing matches “{query}”.</li>}
              {results.map((entry, i) => {
                const Icon = entry.icon;
                const showGroup = i === 0 || results[i - 1]!.group !== entry.group;
                return (
                  <li key={`${entry.group}-${entry.href}`} role="option" aria-selected={i === index}>
                    {showGroup && <p className="px-3 pb-1 pt-2 text-[0.6875rem] text-rf-subtle">{entry.group}</p>}
                    <button
                      type="button"
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => go(entry)}
                      className={cn("flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[0.8125rem]", i === index ? "bg-rf-tile text-rf-ink" : "text-rf-ink-2")}
                    >
                      <Icon className="size-[0.9375rem] text-rf-muted" strokeWidth={1.75} />
                      <span className="flex-1">{entry.label}</span>
                      {i === index && <CornerDownLeft className="size-3.5 text-rf-subtle" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
