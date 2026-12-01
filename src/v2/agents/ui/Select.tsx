"use client";

import { ChevronDown, Search } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../ui/cn";
import { MenuItem, Popover } from "./Popover";

export type Option<T extends string> = { value: T; label: string; icon?: ReactNode };

/** A rounded dropdown: the picked option with its icon, a chevron, and a list that drops under it. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = "Select",
  className = "w-full",
  searchable = false,
  align,
}: {
  value: T | null;
  options: Option<T>[];
  onChange: (value: T) => void;
  label: string;
  placeholder?: string;
  className?: string;
  searchable?: boolean;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = options.find((o) => o.value === value);
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align={align}
      className="w-full"
      trigger={
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "flex h-9 items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3.5 text-left text-[0.8125rem] transition-colors hover:border-rf-line-strong",
            className,
          )}
        >
          {picked?.icon && <span className="text-rf-ink-2 [&>svg]:size-4">{picked.icon}</span>}
          <span className={cn("min-w-0 flex-1 truncate", !picked && "text-rf-subtle")}>{picked?.label ?? placeholder}</span>
          <ChevronDown className={cn("size-4 text-rf-muted transition-transform duration-150", open && "rotate-180")} />
        </button>
      }
    >
      {searchable && (
        <label className="mb-1 flex items-center gap-2 border-b border-rf-line px-2.5 pb-2 pt-1.5">
          <Search className="size-4 text-rf-muted" />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." className="min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none placeholder:text-rf-subtle" />
        </label>
      )}
      <div role="menu" className="rf-scroll max-h-[15rem] overflow-y-auto">
        {shown.map((o) => (
          <MenuItem
            key={o.value}
            icon={o.icon}
            checked={o.value === value}
            onClick={() => {
              onChange(o.value);
              setOpen(false);
              setQuery("");
            }}
          >
            {o.label}
          </MenuItem>
        ))}
        {shown.length === 0 && <p className="px-2.5 py-2 text-[0.7813rem] text-rf-muted">Nothing matches.</p>}
      </div>
    </Popover>
  );
}
