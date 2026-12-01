"use client";

import { CheckCircle2, CircleCheck, Goal, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { ease } from "../../../motion";
import { Button, IconButton } from "../../../ui/Button";
import type { OutputVariable } from "../../fixtures";
import { TextInput } from "../../ui/controls";
import { Select } from "../../ui/Select";

export type Goal = { variable: string; op: "=" | "!=" | "contains"; value: string };

const OPS = [
  { value: "=" as const, label: "=" },
  { value: "!=" as const, label: "≠" },
  { value: "contains" as const, label: "contains" },
];

/** "When does a call count as a win?": one output variable and the value that makes a call a success. */
export function CallGoal({ outputs, goal, onChange }: { outputs: OutputVariable[]; goal: Goal | null; onChange: (goal: Goal | null) => void }) {
  const [editing, setEditing] = useState<Goal | null>(null);
  const first = outputs[0]?.name ?? "";

  const body = editing ? (
    <motion.div key="edit" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast}>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[0.8438rem]">
          <CircleCheck className="size-4 text-rf-ink-2" /> Successful when
        </p>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!editing.variable || !editing.value.trim()}
            onClick={() => {
              onChange({ ...editing, value: editing.value.trim() });
              setEditing(null);
            }}
          >
            Save
          </Button>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Select label="Variable" searchable className="w-[12.5rem]" value={editing.variable || null} options={outputs.map((o) => ({ value: o.name, label: o.name }))} onChange={(variable) => setEditing({ ...editing, variable })} />
        <Select label="Operator" className="w-[7.5rem]" value={editing.op} options={OPS} onChange={(op) => setEditing({ ...editing, op })} />
        <TextInput aria-label="Value" value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} placeholder="Enter value" className="flex-1" />
      </div>
    </motion.div>
  ) : goal ? (
    <motion.div key="set" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast} className="flex items-center gap-2 text-[0.8438rem]">
      <CheckCircle2 className="size-4 text-rf-good" />
      <span className="text-rf-ink-2">Successful when</span>
      <span className="rounded-full bg-rf-pill px-2 py-0.5 text-[0.75rem]">{goal.variable}</span>
      <span className="text-rf-muted">{OPS.find((o) => o.value === goal.op)?.label}</span>
      <span className="rounded-full bg-rf-pill px-2 py-0.5 text-[0.75rem]">{goal.value}</span>
      <span className="flex-1" />
      <Button variant="secondary" size="sm" onClick={() => setEditing(goal)}>
        Edit
      </Button>
      <IconButton label="Remove call goal" className="size-7" onClick={() => onChange(null)}>
        <Trash2 className="size-3.5" />
      </IconButton>
    </motion.div>
  ) : (
    <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={ease.fast} className="flex items-center gap-3">
      <Goal className="size-4 text-rf-muted" />
      <div className="min-w-0 flex-1">
        <p className="text-[0.8438rem]">When does a call count as a win?</p>
        <p className="text-[0.75rem] text-rf-muted">Score every call on one output variable — &ldquo;{first || "call_summary"}&rdquo;, for instance.</p>
      </div>
      <Button size="sm" disabled={!first} onClick={() => setEditing({ variable: first, op: "=", value: "" })}>
        Set call goal
      </Button>
    </motion.div>
  );

  return (
    <motion.div layout transition={ease.soft} className="rounded-2xl border border-rf-line bg-rf-card px-4 py-3.5">
      <AnimatePresence mode="wait" initial={false}>
        {body}
      </AnimatePresence>
    </motion.div>
  );
}
