"use client";

import { BarChart3, Check, Columns3, FlaskConical, Target } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { ButtonLink, IconButton } from "../ui/Button";
import { Bone, Card, EmptyState, PopPanel, SelectMenu, useBriefLoading, useDismiss } from "./kit";
import { GROUP_COLUMNS, groupBy, GroupTable, type GroupColumn } from "./OverviewParts";
import { DocsAndAgents, Panel } from "./TabPanels";
import { OUTCOME_LABELS, type CallRow } from "./types";

type Goal = { name: string; detail: string; hit: (c: CallRow) => boolean };

/** The goals our agents chase; each one is read off the call's outcome. */
const GOALS: Goal[] = [
  { name: "Store visit booked", detail: "The caller agreed a time to visit", hit: (c) => c.visitRequested },
  { name: "Interested lead", detail: "The call ended with the caller interested", hit: (c) => c.outcome === "interested" },
  { name: "Callback set", detail: "The caller asked to be called back", hit: (c) => c.outcome === "callback_requested" },
];

function Ring({ value }: { value: number }) {
  const r = 26;
  const len = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden>
      <circle cx={32} cy={32} r={r} fill="none" stroke="var(--color-rf-tile-hover)" strokeWidth={6} />
      <motion.circle
        cx={32}
        cy={32}
        r={r}
        fill="none"
        stroke="var(--color-rf-brand)"
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={len}
        initial={{ strokeDashoffset: len }}
        animate={{ strokeDashoffset: len * (1 - value) }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      />
    </svg>
  );
}

/** Goals: how many answered calls reached each goal. */
export function Goals({ calls }: { calls: CallRow[] }) {
  const talks = calls.filter((c) => c.status === "connected");
  const anyHit = talks.some((c) => GOALS.some((g) => g.hit(c)));
  if (!anyHit) {
    return (
      <EmptyState
        icon={Target}
        tone="good"
        title="No goal data in this range"
        text="Goals are configured, but no calls met the goal criteria for this date range. Adjust your filters or date range."
        actions={<DocsAndAgents primary="Set goals in agent" />}
      />
    );
  }
  return (
    <Panel>
      <div className="grid gap-5 md:grid-cols-3">
        {GOALS.map((g) => {
          const hits = talks.filter(g.hit).length;
          const rate = talks.length ? hits / talks.length : 0;
          return (
            <Card key={g.name} className="flex items-center gap-4 p-5">
              <div className="relative">
                <Ring value={rate} />
                <span className="absolute inset-0 flex items-center justify-center text-[0.75rem] font-medium tabular-nums">{Math.round(rate * 100)}%</span>
              </div>
              <div className="min-w-0">
                <p className="text-[0.8438rem] font-medium">{g.name}</p>
                <p className="mt-0.5 text-[0.75rem] text-rf-muted">{g.detail}</p>
                <p className="mt-1.5 text-[0.7813rem] tabular-nums text-rf-ink-2">{hits} of {talks.length} conversations</p>
              </div>
            </Card>
          );
        })}
      </div>
    </Panel>
  );
}

/** Experiments: split traffic between agent versions. None run yet, so a skeleton beat, then the empty state. */
export function Experiments() {
  const loading = useBriefLoading("experiments", 700);
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between"><Bone className="h-7 w-32" /><Bone className="h-7 w-56" /></div>
        <Bone className="h-4 w-24" />
        <Bone className="h-[13.125rem] w-full rounded-2xl" />
        <Bone className="h-4 w-24" />
        <Bone className="h-[7.5rem] w-full rounded-2xl" />
      </div>
    );
  }
  return (
    <EmptyState
      icon={FlaskConical}
      tone="warn"
      title="No experiments on this agent yet"
      text="Run one campaign across 2 to 5 committed versions of this agent and split traffic between them. Results show up here, broken down by variant. Beta: agent campaigns only."
      actions={
        <>
          <ButtonLink href="/docs" variant="outline" size="lg">Read the guide</ButtonLink>
          <ButtonLink href="/dashboard/experiments" size="lg">Create experiment</ButtonLink>
        </>
      }
    />
  );
}

type Dim = "campaign" | "agent" | "source" | "outcome" | "callType";

const DIMS: Array<{ value: Dim; label: string; keyOf: (c: CallRow) => string | null }> = [
  { value: "campaign", label: "Campaign", keyOf: (c) => c.campaign },
  { value: "agent", label: "Agent", keyOf: (c) => c.agentName },
  { value: "source", label: "Lead source", keyOf: (c) => c.source.replace(/_/g, " ") },
  { value: "outcome", label: "Outcome", keyOf: (c) => (c.outcome ? OUTCOME_LABELS[c.outcome] ?? c.outcome : null) },
  { value: "callType", label: "Call type", keyOf: (c) => c.callType },
];

function ColumnPicker({ value, onChange }: { value: GroupColumn[]; onChange: (v: GroupColumn[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <IconButton label="Choose columns" onClick={() => setOpen((o) => !o)} className="border border-rf-line bg-rf-card">
        <Columns3 className="size-4" />
      </IconButton>
      <PopPanel open={open} align="right" className="w-[12.5rem]">
        <p className="px-2.5 pb-1 pt-1.5 text-[0.7188rem] text-rf-muted">Columns</p>
        {GROUP_COLUMNS.map((c) => {
          const on = value.includes(c);
          return (
            <button
              key={c}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              onClick={() => onChange(on ? value.filter((v) => v !== c) : GROUP_COLUMNS.filter((x) => x === c || value.includes(x)))}
              className="flex h-9 w-full items-center justify-between rounded-xl px-2.5 text-[0.8125rem] hover:bg-rf-tile-hover"
            >
              {c}
              <span className={`flex size-4 items-center justify-center rounded-[0.3125rem] border ${on ? "border-rf-ink bg-rf-ink text-white" : "border-rf-line-strong"}`}>{on && <Check className="size-3" />}</span>
            </button>
          );
        })}
      </PopPanel>
    </div>
  );
}

/** Group by: the calls split by campaign, agent, source, outcome or call type. */
export function GroupByPanel({ calls }: { calls: CallRow[] }) {
  const [dim, setDim] = useState<Dim>("campaign");
  const [columns, setColumns] = useState<GroupColumn[]>([...GROUP_COLUMNS]);
  const current = DIMS.find((d) => d.value === dim)!;
  const groups = groupBy(calls, current.keyOf);
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <SelectMenu label="Group by" align="left" value={dim} options={DIMS} onChange={setDim} className="w-[9.375rem]" />
        <ColumnPicker value={columns} onChange={setColumns} />
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={BarChart3} tone="pink" title={`No ${current.label.toLowerCase()} data`} text="No data available for the selected filters." actions={<DocsAndAgents />} />
      ) : (
        <GroupTable name={current.label} groups={groups} columns={columns} emptyTitle="No data" />
      )}
    </div>
  );
}
