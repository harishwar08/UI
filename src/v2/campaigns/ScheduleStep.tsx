"use client";

import { PillTabs } from "../ui/PillTabs";
import { Field } from "../deploy/kit/Field";
import { Select, type Option } from "../deploy/kit/Select";

export type Schedule = { when: "now" | "later"; windowStart: string; windowEnd: string; maxConcurrent: number; maxAttempts: number; retryAfterMinutes: number };

export const DEFAULT_SCHEDULE: Schedule = { when: "now", windowStart: "10:00", windowEnd: "19:00", maxConcurrent: 3, maxAttempts: 2, retryAfterMinutes: 120 };

// TRAI calling hours, as the API enforces: every half hour from 09:00 to 21:00.
const TIMES: Option[] = Array.from({ length: 25 }, (_, i) => {
  const t = `${String(9 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
  return { value: t, label: t };
});
const RETRIES: Option[] = [
  { value: "30", label: "30 min" },
  { value: "60", label: "1 hour" },
  { value: "120", label: "2 hours" },
  { value: "240", label: "4 hours" },
  { value: "1440", label: "Next day" },
];
const numbersUpTo = (n: number): Option[] => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

export function scheduleProblem(s: Schedule): string | null {
  return s.windowEnd <= s.windowStart ? "End time must be after start time" : null;
}

/** Step 3: start now or save for later, the calling hours, and how often to try each number. */
export function ScheduleStep({ value, onChange }: { value: Schedule; onChange: (next: Schedule) => void }) {
  const problem = scheduleProblem(value);
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 px-0.5 text-[0.7813rem] font-medium text-rf-ink-2">Start</p>
        <PillTabs
          framed
          tabs={[
            { value: "now", label: "Start now" },
            { value: "later", label: "Save as draft" },
          ]}
          value={value.when}
          onChange={(when) => onChange({ ...value, when })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Calling hours from" required error={problem}>
          {(id) => <Select id={id} options={TIMES} value={value.windowStart} onChange={(windowStart) => onChange({ ...value, windowStart })} />}
        </Field>
        <Field label="To" required>
          {(id) => <Select id={id} options={TIMES} value={value.windowEnd} onChange={(windowEnd) => onChange({ ...value, windowEnd })} />}
        </Field>
        <Field label="Calls at once">
          {(id) => <Select id={id} searchable={false} options={numbersUpTo(10)} value={String(value.maxConcurrent)} onChange={(v) => onChange({ ...value, maxConcurrent: Number(v) })} />}
        </Field>
        <Field label="Tries per number">
          {(id) => <Select id={id} searchable={false} options={numbersUpTo(5)} value={String(value.maxAttempts)} onChange={(v) => onChange({ ...value, maxAttempts: Number(v) })} />}
        </Field>
        {value.maxAttempts > 1 && (
          <Field label="Retry after">
            {(id) => <Select id={id} searchable={false} options={RETRIES} value={String(value.retryAfterMinutes)} onChange={(v) => onChange({ ...value, retryAfterMinutes: Number(v) })} />}
          </Field>
        )}
      </div>
      <p className="px-0.5 text-[0.7188rem] text-rf-muted">Times are in IST. Calls are only placed between 09:00 and 21:00.</p>
    </div>
  );
}
