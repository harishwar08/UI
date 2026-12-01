"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { input } from "@/components/studio/fields";
import { PICKER_VARIABLES, variableTrigger } from "@/lib/studio/variables";

type Menu = { start: number; end: number; query: string };

/**
 * A text box where typing {{ or @ lists the details a call fills in, such as the caller's name.
 * Picking one inserts {{lead_name}}; arrows move through the list, Enter or Tab picks, Esc closes.
 */
export function VariableField({
  value,
  onChange,
  label,
  max,
  rows = 3,
  placeholder,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  max: number;
  rows?: number;
  placeholder?: string;
  // Added to the text box's own classes.
  className?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [active, setActive] = useState(0);

  const options = menu
    ? PICKER_VARIABLES.filter((v) => v.name.includes(menu.query.toLowerCase()) || v.label.toLowerCase().includes(menu.query.toLowerCase()))
    : [];
  const open = menu !== null && options.length > 0;

  function track(text: string, caret: number) {
    const trigger = variableTrigger(text.slice(0, caret));
    if (!trigger) return setMenu(null);
    setMenu({ start: caret - trigger.length, end: caret, query: trigger.query });
    setActive(0);
  }

  function pick(name: string) {
    if (!menu) return;
    const token = `{{${name}}}`;
    // Swallow a "}}" the writer already typed after the cursor.
    const rest = value.slice(menu.end).replace(/^\s*\}\}/, "");
    onChange(value.slice(0, menu.start) + token + rest);
    setMenu(null);
    const caret = menu.start + token.length;
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(caret, caret);
    });
  }

  function openAtCursor() {
    const el = box.current;
    const at = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : at;
    setMenu({ start: at, end, query: "" });
    setActive(0);
    el?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const by = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + by + options.length) % options.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(options[Math.min(active, options.length - 1)].name);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMenu(null);
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={box}
        aria-label={label}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          track(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={onKeyDown}
        onClick={(e) => track(value, e.currentTarget.selectionStart)}
        onBlur={() => setMenu(null)}
        className={`${input} resize-y leading-relaxed ${className}`}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Details to insert"
          className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-border bg-surface py-1 shadow-lg"
        >
          {options.map((v, i) => (
            <li
              key={v.name}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click, so the text box keeps its cursor until the pick lands.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(v.name);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5 text-sm ${i === active ? "bg-background" : ""}`}
            >
              <span className="text-ink">{v.label}</span>
              <code className="text-xs text-muted">{`{{${v.name}}}`}</code>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1 flex items-center gap-3 text-xs text-muted">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openAtCursor}
          className="font-semibold text-foreground underline-offset-2 hover:underline"
        >
          Insert a detail
        </button>
        <span className="hidden sm:inline">or type {"{{"} or @</span>
        <span className={`ml-auto ${value.length > max ? "text-red-700 dark:text-red-300" : ""}`}>
          {value.length.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")}
        </span>
      </div>
    </div>
  );
}
