"use client";

import { Phone, TriangleAlert, Waypoints } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { ease } from "../../motion";
import { ButtonLink } from "../../ui/Button";
import { PillTabs } from "../../ui/PillTabs";
import { formatPhone } from "@/lib/format";
import { Field } from "./Field";
import { Select, type Option } from "./Select";
import { providerName, type AgentChoice, type NumberChoice } from "./types";

export type Target = { agentId: string | null; version: string | null; connection: string | null; mode: "number" | "group"; numberIds: string[]; groups: string[] };
export type TargetErrors = { agent?: string; version?: string; connection?: string; numbers?: string };

export const EMPTY_TARGET: Target = { agentId: null, version: null, connection: null, mode: "number", numberIds: [], groups: [] };

/** RepeatFree's own line, which a campaign can call from when the business has no number yet. */
export const SHARED_LINE = "shared";

function connectionLabel(provider: string): string {
  return provider === "vobiz" ? "RepeatFree Managed (Vobiz)" : `${providerName(provider)} connection`;
}

export function connectionsOf(numbers: NumberChoice[], shared: boolean): Option[] {
  const providers = [...new Set(numbers.map((n) => n.provider))];
  const options: Option[] = providers.map((p) => ({ value: p, label: connectionLabel(p), icon: <Waypoints className="size-3.5 text-rf-brand" /> }));
  if (shared) options.push({ value: SHARED_LINE, label: "RepeatFree shared line", hint: "1 call at a time", icon: <Waypoints className="size-3.5 text-rf-muted" /> });
  return options;
}

/** The numbers the target reaches: the picked ones, or every number on the connection by group. */
export function targetNumbers(target: Target, numbers: NumberChoice[]): NumberChoice[] {
  if (!target.connection || target.connection === SHARED_LINE) return [];
  const onConnection = numbers.filter((n) => n.provider === target.connection);
  return target.mode === "group" ? (target.groups.length ? onConnection : []) : onConnection.filter((n) => target.numberIds.includes(n.id));
}

export function checkTarget(target: Target, numbers: NumberChoice[], agents: AgentChoice[]): TargetErrors {
  const errors: TargetErrors = {};
  if (!target.agentId) errors.agent = "Agent is required";
  const version = agents.find((a) => a.id === target.agentId)?.versions.find((v) => v.value === target.version);
  if (target.agentId && !version) errors.version = "Version is required";
  else if (version && !version.committed) errors.version = "Commit this version before deploying";
  if (!target.connection) errors.connection = "Connection is required";
  if (target.connection !== SHARED_LINE && targetNumbers(target, numbers).length === 0) errors.numbers = "At least one phone number is required";
  return errors;
}

/**
 * "Select agent" with its version beside it, and the grey "Connections" well: the connection, and
 * its numbers picked one by one or as a group. A draft version shows the commit warning.
 */
export function AgentTarget({
  agents,
  numbers,
  value,
  onChange,
  errors,
  shared = false,
}: {
  agents: AgentChoice[];
  numbers: NumberChoice[];
  value: Target;
  onChange: (next: Target) => void;
  errors: TargetErrors;
  shared?: boolean;
}) {
  const agent = agents.find((a) => a.id === value.agentId) ?? null;
  const version = agent?.versions.find((v) => v.value === value.version) ?? null;
  const agentOptions: Option[] = agents.map((a) => ({ value: a.id, label: a.name, icon: <Phone className="size-3.5 text-rf-muted" /> }));
  const versionOptions: Option[] = (agent?.versions ?? []).map((v) => ({ value: v.value, label: v.label }));
  const onConnection = numbers.filter((n) => n.provider === value.connection);
  const numberOptions: Option[] = onConnection.map((n) => ({ value: n.id, label: formatPhone(n.number) }));
  const groupOptions: Option[] = value.connection && value.connection !== SHARED_LINE ? [{ value: "all", label: `All ${connectionLabel(value.connection)} numbers`, hint: String(onConnection.length) }] : [];
  const noNumbers = !value.connection || value.connection === SHARED_LINE;

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 px-0.5 text-[0.7813rem] font-medium text-rf-ink-2">
          Select agent<span className="ml-0.5 text-rf-bad">*</span>
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field error={errors.agent}>
            {(id) => (
              <Select
                id={id}
                options={agentOptions}
                value={value.agentId}
                placeholder="Select an agent"
                invalid={Boolean(errors.agent)}
                onChange={(agentId) => {
                  const next = agents.find((a) => a.id === agentId);
                  onChange({ ...value, agentId, version: next?.versions[0]?.value ?? null });
                }}
              />
            )}
          </Field>
          <Field error={errors.version && version?.committed !== false ? errors.version : undefined}>
            {(id) => <Select id={id} options={versionOptions} value={value.version} placeholder="Version" searchable={false} disabled={!agent} onChange={(v) => onChange({ ...value, version: v })} />}
          </Field>
        </div>
        <AnimatePresence initial={false}>
          {agent && version && !version.committed && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={ease.soft} className="overflow-hidden">
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-rf-line bg-rf-card p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-rf-warn-soft text-rf-warn">
                  <TriangleAlert className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.7813rem] font-medium">This version is not committed</p>
                  <p className="text-[0.7188rem] text-rf-muted">Switch to a committed version or commit this version before deploying.</p>
                </div>
                {agent.versions.some((v) => v.committed) ? (
                  <button type="button" onClick={() => onChange({ ...value, version: agent.versions.find((v) => v.committed)!.value })} className="rounded-full bg-rf-ink px-3 py-1.5 text-[0.75rem] font-medium text-white hover:bg-black">
                    Use {agent.versions.find((v) => v.committed)!.label}
                  </button>
                ) : (
                  <ButtonLink href={`/dashboard/agents/${agent.id}`} size="sm">
                    Commit version
                  </ButtonLink>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div>
        <p className="mb-1.5 px-0.5 text-[0.7813rem] font-medium text-rf-ink-2">
          Connections<span className="ml-0.5 text-rf-bad">*</span>
        </p>
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-rf-tile p-3">
          <Field label="Connection" error={errors.connection}>
            {(id) => (
              <Select
                id={id}
                options={connectionsOf(numbers, shared)}
                value={value.connection}
                placeholder="Select a connection"
                invalid={Boolean(errors.connection)}
                empty="No connections yet. Add a phone number first."
                onChange={(connection) => onChange({ ...value, connection, numberIds: [], groups: [] })}
              />
            )}
          </Field>
          <Field
            label="Phone numbers"
            error={errors.numbers}
            hint={<span className="block text-right">must include +91 or 0 prefix</span>}
            aside={
              <PillTabs
                tabs={[
                  { value: "number", label: "By number" },
                  { value: "group", label: "By group" },
                ]}
                value={value.mode}
                onChange={(mode) => onChange({ ...value, mode })}
                className="-my-1 [&_button]:h-6 [&_button]:px-2 [&_button]:text-[0.7188rem]"
              />
            }
          >
            {(id) =>
              value.mode === "number" ? (
                <Select id={id} multiple options={numberOptions} value={value.numberIds} disabled={noNumbers} placeholder={noNumbers ? (value.connection === SHARED_LINE ? "Shared line number" : "Select a connection first") : "Select phone numbers"} invalid={Boolean(errors.numbers)} onChange={(numberIds) => onChange({ ...value, numberIds })} />
              ) : (
                <Select id={id} multiple options={groupOptions} value={value.groups} disabled={noNumbers} placeholder={noNumbers ? "Select a connection first" : "Select groups"} invalid={Boolean(errors.numbers)} onChange={(groups) => onChange({ ...value, groups })} />
              )
            }
          </Field>
        </div>
      </div>
    </div>
  );
}
