"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { ease } from "../../motion";
import { cn } from "../../ui/cn";

export type Option = { value: string; label: string; icon?: ReactNode; hint?: string; disabled?: boolean };

type Rect = { left: number; top: number; width: number };

/** Keeps a floating list under its trigger, above dialogs, while the page scrolls. */
function useAnchor(open: boolean) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (r) setRect({ left: r.left, top: r.bottom + 4, width: r.width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  return { anchor, rect };
}

type SelectProps = {
  options: Option[];
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  id?: string;
  className?: string;
  empty?: string;
} & ({ multiple?: false; value: string | null; onChange: (value: string) => void } | { multiple: true; value: string[]; onChange: (value: string[]) => void });

/**
 * The reference's dropdowns: a pill trigger whose chevron turns, and a white list that drops in
 * under it with a search box at the top. Multiple mode ticks each pick and stays open.
 */
export function Select(props: SelectProps) {
  const { options, placeholder = "Select", invalid, disabled, searchable = true, id, className, empty = "Nothing found" } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { anchor, rect } = useAnchor(open);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !list.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, anchor]);

  const picked = props.multiple ? options.filter((o) => props.value.includes(o.value)) : options.filter((o) => o.value === props.value);
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

  function choose(option: Option) {
    if (option.disabled) return;
    if (props.multiple) {
      const next = props.value.includes(option.value) ? props.value.filter((v) => v !== option.value) : [...props.value, option.value];
      props.onChange(next);
      return;
    }
    props.onChange(option.value);
    setOpen(false);
  }

  const summary =
    picked.length === 0 ? null : picked.length === 1 ? (
      <span className="flex min-w-0 items-center gap-2">
        {picked[0]!.icon}
        <span className="truncate">{picked[0]!.label}</span>
      </span>
    ) : (
      <span className="truncate">{picked.map((p) => p.label).join(", ")}</span>
    );

  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setOpen((v) => !v);
        }}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-full border bg-rf-card px-3.5 text-left text-[0.8125rem] transition-[border-color,box-shadow] duration-150",
          invalid ? "border-rf-bad" : open ? "border-rf-line-strong shadow-[0_0_0_3px_rgb(17_17_17/0.04)]" : "border-rf-line hover:border-rf-line-strong",
          "disabled:cursor-not-allowed disabled:bg-rf-tile",
          className,
        )}
      >
        {summary ?? <span className="truncate text-rf-subtle">{placeholder}</span>}
        <ChevronDown className={cn("size-3.5 shrink-0 text-rf-muted transition-transform duration-150", open && "rotate-180")} />
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && rect && (
              <motion.div
                ref={list}
                role="listbox"
                aria-multiselectable={props.multiple || undefined}
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -2, transition: ease.fast }}
                transition={ease.fast}
                style={{ left: rect.left, top: rect.top, width: Math.max(rect.width, 200) }}
                className="rf-app fixed z-[95] origin-top overflow-hidden rounded-2xl border border-rf-line bg-rf-card p-1 shadow-rf-pop"
              >
                {searchable && (
                  <label className="mb-1 flex items-center gap-2 border-b border-rf-line px-2.5 pb-2 pt-1.5">
                    <Search className="size-3.5 text-rf-muted" />
                    <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." className="min-w-0 flex-1 bg-transparent text-[0.7813rem] outline-none placeholder:text-rf-subtle" />
                  </label>
                )}
                <div className="rf-scroll max-h-60 overflow-y-auto">
                  {shown.map((option) => {
                    const on = picked.some((p) => p.value === option.value);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={on}
                        disabled={option.disabled}
                        onClick={() => choose(option)}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[0.7813rem] text-rf-ink-2 transition-colors hover:bg-rf-tile disabled:cursor-not-allowed disabled:text-rf-subtle disabled:hover:bg-transparent"
                      >
                        {option.icon}
                        <span className="min-w-0 flex-1 truncate">{option.label}</span>
                        {option.hint && <span className="text-[0.6875rem] text-rf-subtle">{option.hint}</span>}
                        {on && <Check className="size-3.5 text-rf-ink" />}
                      </button>
                    );
                  })}
                  {shown.length === 0 && <p className="px-3 py-4 text-center text-[0.75rem] text-rf-muted">{empty}</p>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
