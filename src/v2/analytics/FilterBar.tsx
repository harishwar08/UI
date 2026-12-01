"use client";

import { Check, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../motion";
import { cn } from "../ui/cn";
import { DateRangePicker } from "./DateRangePicker";
import { FILTER_FIELDS, type FilterState } from "./filters";
import { PopPanel, useDismiss } from "./kit";
import type { DateRange } from "./metrics";

function Chip({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-rf-line bg-rf-tile pl-2.5 pr-1.5 text-[0.7188rem] text-rf-ink">
      {label}
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="flex size-4 items-center justify-center rounded-full text-rf-muted hover:bg-rf-pill-hover hover:text-rf-ink"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

/** "All Campaigns ×": a wide pill holding the picked campaigns as chips, with a tick list below. */
function CampaignSelect({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((v) => v !== c) : [...value, c]);
  return (
    <div ref={ref} className="relative">
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen((o) => !o)}
        className="flex h-9 w-[14rem] cursor-pointer items-center gap-1.5 rounded-full border border-rf-line bg-rf-card pl-1.5 pr-3 transition-colors hover:border-rf-line-strong"
      >
        <span className="flex min-w-0 flex-1 gap-1 overflow-hidden">
          {value.length === 0 ? <Chip label="All Campaigns" /> : value.map((c) => <Chip key={c} label={c} onRemove={() => toggle(c)} />)}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={ease.fast}>
          <ChevronDown className="size-4 text-rf-muted" />
        </motion.span>
      </div>
      <PopPanel open={open} className="w-[16.25rem]">
        {options.length === 0 ? (
          <p className="px-2.5 py-3 text-[0.7813rem] text-rf-muted">No campaigns yet. Calls from outbound campaigns show up here.</p>
        ) : (
          <ul role="listbox" aria-label="Campaigns" aria-multiselectable>
            {options.map((c) => (
              <li key={c}>
                <button type="button" role="option" aria-selected={value.includes(c)} onClick={() => toggle(c)} className="flex h-9 w-full items-center justify-between gap-3 rounded-xl px-2.5 text-left text-[0.8125rem] hover:bg-rf-tile-hover">
                  <span className="truncate">{c}</span>
                  {value.includes(c) && <Check className="size-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopPanel>
    </div>
  );
}

/** "Add filter": a searchable list of call fields; picking one adds a chip with its own value box. */
function AddFilter({ onAdd }: { onAdd: (field: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useDismiss(open, () => setOpen(false));
  const fields = Object.keys(FILTER_FIELDS).filter((f) => f.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-9 items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3.5 text-[0.8125rem] text-rf-ink transition-colors hover:border-rf-line-strong">
        <SlidersHorizontal className="size-4 text-rf-ink-2" /> Add filter
      </button>
      <PopPanel open={open} className="w-[13rem] p-0">
        <label className="flex h-11 items-center gap-2 border-b border-rf-line px-3">
          <Search className="size-4 text-rf-muted" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search..." aria-label="Search fields" className="min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none placeholder:text-rf-subtle" />
        </label>
        <ul className="rf-scroll max-h-[10.5rem] overflow-y-auto p-1.5">
          {fields.map((f) => (
            <li key={f}>
              <button
                type="button"
                onClick={() => {
                  onAdd(f);
                  setOpen(false);
                  setQ("");
                }}
                className="flex h-[2.125rem] w-full items-center rounded-xl px-2.5 text-left text-[0.8125rem] hover:bg-rf-tile-hover"
              >
                {f}
              </button>
            </li>
          ))}
          {fields.length === 0 && <li className="px-2.5 py-2 text-[0.7813rem] text-rf-muted">No fields match</li>}
        </ul>
      </PopPanel>
    </div>
  );
}

/** The row above the tabs: campaigns, date range, extra field filters. */
export function FilterBar({
  campaigns,
  filters,
  onFilters,
  range,
  onRange,
  showCampaigns = true,
}: {
  campaigns: string[];
  filters: FilterState;
  onFilters: (f: FilterState) => void;
  range: DateRange;
  onRange: (r: DateRange) => void;
  showCampaigns?: boolean;
}) {
  const setField = (id: number, value: string) => onFilters({ ...filters, fields: filters.fields.map((f) => (f.id === id ? { ...f, value } : f)) });
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {showCampaigns && <CampaignSelect options={campaigns} value={filters.campaigns} onChange={(c) => onFilters({ ...filters, campaigns: c })} />}
      <DateRangePicker value={range} onChange={onRange} />
      <AnimatePresence initial={false}>
        {filters.fields.map((f) => (
          <motion.label
            key={f.id}
            layout
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={ease.fast}
            className="flex h-9 items-center gap-1.5 rounded-full border border-rf-brand/30 bg-rf-brand-softer pl-3 pr-1.5 text-[0.7813rem]"
          >
            <span className="text-rf-brand">{f.field}</span>
            <span className="text-rf-muted">{FILTER_FIELDS[f.field]?.kind === "number" ? "≥" : "has"}</span>
            <input
              autoFocus
              value={f.value}
              onChange={(e) => setField(f.id, e.target.value)}
              placeholder="value"
              aria-label={`${f.field} value`}
              className={cn("w-[5.625rem] bg-transparent text-rf-ink outline-none placeholder:text-rf-subtle")}
            />
            <button
              type="button"
              aria-label={`Remove ${f.field} filter`}
              onClick={() => onFilters({ ...filters, fields: filters.fields.filter((x) => x.id !== f.id) })}
              className="flex size-6 items-center justify-center rounded-full text-rf-muted hover:bg-rf-brand-soft hover:text-rf-brand"
            >
              <X className="size-3.5" />
            </button>
          </motion.label>
        ))}
      </AnimatePresence>
      <AddFilter onAdd={(field) => onFilters({ ...filters, fields: [...filters.fields, { id: Date.now(), field, value: "" }] })} />
    </div>
  );
}
