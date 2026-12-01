"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { SearchPill } from "../../../home/Recents";
import { Button } from "../../../ui/Button";
import { PillTabs } from "../../../ui/PillTabs";
import { useToast } from "../../../ui/Toast";
import { newId, type InputVariable, type OutputVariable } from "../../fixtures";
import { RowMenu, TabToolbar, TableCard, TableRow } from "../../ui/Table";
import { CallGoal, type Goal } from "./CallGoal";
import { InputVariableDialog, OutputVariableDialog } from "./VariableDialogs";

export type VariablesState = { inputs: InputVariable[]; outputs: OutputVariable[]; goal: Goal | null };

const IN_COLS = "1fr 1fr 2.5rem";
const OUT_COLS = "1fr 1fr 1.3fr 2.5rem";

type Editing = { kind: "input" | "output"; id: string | null } | null;

/** Variables: what the agent is given before a call (input) and what is pulled out after (output). */
export function VariablesTab({ state, onChange }: { state: VariablesState; onChange: (next: VariablesState) => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<"input" | "output">("input");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const q = query.trim().toLowerCase();
  const inputs = state.inputs.filter((v) => v.name.toLowerCase().includes(q));
  const outputs = state.outputs.filter((v) => v.name.toLowerCase().includes(q));

  const editInput = editing?.kind === "input" ? state.inputs.find((v) => v.id === editing.id) ?? null : null;
  const editOutput = editing?.kind === "output" ? state.outputs.find((v) => v.id === editing.id) ?? null : null;

  const saveInput = (v: Omit<InputVariable, "id">) => {
    const inputs = editInput ? state.inputs.map((x) => (x.id === editInput.id ? { ...x, ...v } : x)) : [...state.inputs, { id: newId("in"), ...v }];
    onChange({ ...state, inputs });
    toast(editInput ? "Variable updated" : "Variable created");
    setEditing(null);
  };
  const saveOutput = (v: Omit<OutputVariable, "id">) => {
    const outputs = editOutput ? state.outputs.map((x) => (x.id === editOutput.id ? { ...x, ...v } : x)) : [...state.outputs, { id: newId("out"), ...v }];
    onChange({ ...state, outputs });
    toast(editOutput ? "Variable updated" : "Variable created");
    setEditing(null);
  };

  return (
    <div className="mx-auto w-full max-w-[51rem]">
      <TabToolbar
        left={
          <PillTabs
            framed
            tabs={[
              { value: "input", label: "Input variables" },
              { value: "output", label: "Output variables" },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
        right={
          <>
            <SearchPill value={query} onChange={setQuery} className="h-9 w-[15rem]" />
            <Button size="lg" icon={<Plus className="size-4" />} onClick={() => setEditing({ kind: tab, id: null })}>
              Add
            </Button>
          </>
        }
      />

      {tab === "input" ? (
        <TableCard columns={["Variable name", "Default value", ""]} template={IN_COLS}>
          {inputs.map((v) => (
            <TableRow key={v.id} id={v.id} template={IN_COLS}>
              <span className="truncate font-medium">{v.name}</span>
              <span className="truncate text-rf-ink-2">{v.value || <span className="text-rf-subtle">—</span>}</span>
              <RowMenu onEdit={() => setEditing({ kind: "input", id: v.id })} onDelete={() => onChange({ ...state, inputs: state.inputs.filter((x) => x.id !== v.id) })} />
            </TableRow>
          ))}
          {inputs.length === 0 && <p className="px-3 py-8 text-center text-[0.7813rem] text-rf-muted">{q ? "No variable matches your search." : "No input variables yet. Add one to fill it in before each call."}</p>}
        </TableCard>
      ) : (
        <div className="space-y-5">
          <CallGoal outputs={state.outputs} goal={state.goal} onChange={(goal) => onChange({ ...state, goal })} />
          <TableCard columns={["Variable name", "Data type", "Extraction prompt", ""]} template={OUT_COLS}>
            {outputs.map((v) => (
              <TableRow key={v.id} id={v.id} template={OUT_COLS}>
                <span className="truncate font-medium">{v.name}</span>
                <span className="text-rf-ink-2">{v.type}</span>
                <span className="line-clamp-2 pr-4 text-rf-ink-2">{v.prompt}</span>
                <RowMenu
                  onEdit={() => setEditing({ kind: "output", id: v.id })}
                  onDelete={() => onChange({ ...state, outputs: state.outputs.filter((x) => x.id !== v.id), goal: state.goal?.variable === v.name ? null : state.goal })}
                />
              </TableRow>
            ))}
            {outputs.length === 0 && <p className="px-3 py-8 text-center text-[0.7813rem] text-rf-muted">No output variables yet.</p>}
          </TableCard>
        </div>
      )}

      <InputVariableDialog
        key={`in-${editing?.id ?? "new"}-${editing?.kind === "input"}`}
        open={editing?.kind === "input"}
        initial={editInput}
        taken={state.inputs.filter((v) => v.id !== editInput?.id).map((v) => v.name)}
        onClose={() => setEditing(null)}
        onSave={saveInput}
      />
      <OutputVariableDialog
        key={`out-${editing?.id ?? "new"}-${editing?.kind === "output"}`}
        open={editing?.kind === "output"}
        initial={editOutput}
        taken={state.outputs.filter((v) => v.id !== editOutput?.id).map((v) => v.name)}
        onClose={() => setEditing(null)}
        onSave={saveOutput}
      />
    </div>
  );
}
