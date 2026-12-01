"use client";

import { useState } from "react";

import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import type { InputVariable, OutputVariable } from "../../fixtures";
import { FieldLabel, TextArea, TextInput, Toggle } from "../../ui/controls";
import { Select } from "../../ui/Select";

const NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function nameError(name: string, taken: string[]): string | null {
  if (!name) return null;
  if (!NAME.test(name)) return "Use letters, digits and underscores, starting with a letter.";
  if (taken.includes(name)) return "A variable already has this name.";
  return null;
}

/** "Create input variable": a name, a default value, and whether the agent keeps it in mind. */
export function InputVariableDialog({
  open,
  initial,
  taken,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: InputVariable | null;
  taken: string[];
  onClose: () => void;
  onSave: (v: Omit<InputVariable, "id">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [value, setValue] = useState(initial?.value ?? "");
  const [inContext, setInContext] = useState(initial?.inContext ?? true);
  const error = nameError(name.trim(), taken);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width="max-w-[32rem]"
      title={initial ? "Edit input variable" : "Create input variable"}
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" disabled={!name.trim() || !!error} onClick={() => onSave({ name: name.trim(), value, inContext })}>
            {initial ? "Save" : "Create Variable"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel htmlFor="var-name">Variable Name</FieldLabel>
          <TextInput id="var-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. customer_name" invalid={!!error} />
          {error && <p className="mt-1 text-[0.75rem] text-rf-bad">{error}</p>}
        </div>
        <div>
          <FieldLabel htmlFor="var-default">Default Value</FieldLabel>
          <TextInput id="var-default" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Enter default value" />
        </div>
        <div className="flex items-center justify-between gap-4 rounded-xl border border-rf-line px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-[0.8125rem]">Include in context</p>
            <p className="truncate text-[0.75rem] text-rf-muted">Keep this variable available to the agent during the whole call</p>
          </div>
          <Toggle on={inContext} onChange={setInContext} label="Include in context" />
        </div>
      </div>
    </Dialog>
  );
}

const TYPES = [
  { value: "string" as const, label: "string" },
  { value: "number" as const, label: "number" },
  { value: "boolean" as const, label: "boolean" },
];

/** "Create output variable": what to pull out of each call once it ends. */
export function OutputVariableDialog({
  open,
  initial,
  taken,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: OutputVariable | null;
  taken: string[];
  onClose: () => void;
  onSave: (v: Omit<OutputVariable, "id">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<OutputVariable["type"]>(initial?.type ?? "string");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const error = nameError(name.trim(), taken);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width="max-w-[32rem]"
      title={initial ? "Edit output variable" : "Create output variable"}
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" disabled={!name.trim() || !prompt.trim() || !!error} onClick={() => onSave({ name: name.trim(), type, prompt: prompt.trim() })}>
            {initial ? "Save" : "Create Variable"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel htmlFor="out-name">Variable Name</FieldLabel>
          <TextInput id="out-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. visit_booked" invalid={!!error} />
          {error && <p className="mt-1 text-[0.75rem] text-rf-bad">{error}</p>}
        </div>
        <div>
          <FieldLabel>Data type</FieldLabel>
          <Select label="Data type" value={type} options={TYPES} onChange={setType} />
        </div>
        <div>
          <FieldLabel htmlFor="out-prompt">Extraction prompt</FieldLabel>
          <TextArea id="out-prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="What to pull out of the call, e.g. whether the caller agreed to a store visit" />
        </div>
      </div>
    </Dialog>
  );
}
