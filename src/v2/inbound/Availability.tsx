"use client";

import { AnimatePresence, motion } from "motion/react";

import { ease } from "../motion";
import { cn } from "../ui/cn";
import { PillTabs } from "../ui/PillTabs";
import { Field } from "../deploy/kit/Field";
import { Select } from "../deploy/kit/Select";

export type Availability = { mode: "always" | "custom"; days: string[]; start: string; end: string };

export const DEFAULT_AVAILABILITY: Availability = { mode: "always", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], start: "09:00", end: "19:00" };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`).map((t) => ({ value: t, label: t }));

export function describeAvailability(a: Availability): string {
  return a.mode === "always" ? "Always on, 24 × 7" : `${a.days.join(", ") || "No days"} · ${a.start}–${a.end} IST`;
}

/** Step 2: when the agent picks up. Always on, or chosen days and hours with an after-hours rule. */
export function AvailabilityStep({ value, onChange }: { value: Availability; onChange: (next: Availability) => void }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 px-0.5 text-[0.7813rem] font-medium text-rf-ink-2">When should the agent answer?</p>
        <PillTabs
          framed
          tabs={[
            { value: "always", label: "Always on" },
            { value: "custom", label: "Custom hours" },
          ]}
          value={value.mode}
          onChange={(mode) => onChange({ ...value, mode })}
        />
      </div>
      <AnimatePresence initial={false}>
        {value.mode === "custom" && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="space-y-4 overflow-hidden">
            <div>
              <p className="mb-2 px-0.5 text-[0.7813rem] font-medium text-rf-ink-2">Days</p>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((day) => {
                  const on = value.days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onChange({ ...value, days: on ? value.days.filter((d) => d !== day) : [...value.days, day] })}
                      className={cn("h-8 w-12 rounded-full border text-[0.75rem] font-medium transition-colors", on ? "border-rf-ink bg-rf-ink text-white" : "border-rf-line bg-rf-card text-rf-ink-2 hover:border-rf-line-strong")}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">{(id) => <Select id={id} options={TIMES} value={value.start} onChange={(start) => onChange({ ...value, start })} />}</Field>
              <Field label="To">{(id) => <Select id={id} options={TIMES} value={value.end} onChange={(end) => onChange({ ...value, end })} />}</Field>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
