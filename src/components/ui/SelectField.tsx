"use client";

import { useEffect, useId, useRef, useState } from "react";

export type SelectOption = { value: string; label: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  /** "lg" for the account pages' pill fields, "sm" for the dashboard's. */
  size?: "sm" | "lg";
  className?: string;
  disabled?: boolean;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

/**
 * A pick-one list in the page's own style, in place of the browser's <select>. Arrows, Home
 * and End move, Enter or Space picks, Esc closes, and typing a letter jumps to the next choice
 * that starts with it.
 */
export function SelectField({ value, onChange, options, placeholder = "Pick one", size = "sm", className = "", disabled, ...labelling }: Props) {
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.value === value);
  const lg = size === "lg";

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  // The whole list first, so one near the bottom of the screen scrolls into sight, then the highlight.
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    if (disabled) return;
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!open) return show();
        setActive((i) => Math.min(options.length - 1, Math.max(0, i + (event.key === "ArrowDown" ? 1 : -1))));
        break;
      case "Home":
      case "End":
        if (!open) return;
        event.preventDefault();
        setActive(event.key === "Home" ? 0 : options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (open) choose(active);
        else show();
        break;
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
      default: {
        if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
        const letter = event.key.toLowerCase();
        const from = open ? active : options.findIndex((option) => option.value === value);
        const next = [...options.slice(from + 1), ...options.slice(0, from + 1)].find((option) => option.label.toLowerCase().startsWith(letter));
        if (!next) return;
        if (!open) show();
        setActive(options.indexOf(next));
      }
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        {...labelling}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={disabled}
        // Space picks on keydown; this stops its keyup click from closing the list again.
        onKeyUp={(event) => event.key === " " && event.preventDefault()}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`${className} flex cursor-pointer items-center justify-between gap-3 text-left disabled:cursor-default`}
      >
        <span className={`truncate ${selected ? "" : "text-muted/75"}`}>{selected?.label ?? placeholder}</span>
        <svg
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-labelledby={labelling["aria-labelledby"]}
          className={`absolute inset-x-0 z-30 max-h-80 overflow-auto border border-border bg-surface shadow-[0_12px_32px_-8px_rgb(11_23_51/0.18)] ${
            lg ? "mt-2 rounded-3xl p-2" : "mt-1 rounded-xl p-1"
          }`}
        >
          {options.map((option, i) => {
            const isSelected = option.value === value;
            return (
              <li
                key={option.value}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={isSelected}
                // Keeps focus on the button, so the keyboard still drives the list.
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 ${
                  lg ? "rounded-2xl px-4 py-2.5 text-[15px]" : "rounded-lg px-3 py-2 text-sm"
                } ${i === active ? "bg-accent-soft" : ""} ${isSelected ? "font-semibold text-accent" : "text-ink"}`}
              >
                {option.label}
                {isSelected ? (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
