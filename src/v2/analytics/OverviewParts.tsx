"use client";

import { BarChart3 } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";

import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { Card, EmptyState } from "./kit";
import { kpis, tally } from "./metrics";
import { clock, OUTCOME_LABELS, STATUS_LABELS, type CallRow } from "./types";

const BAR_TONES = ["bg-rf-brand", "bg-[#5b82e6]", "bg-[#93acef]", "bg-[#bfcdf5]", "bg-[#dbe3fa]", "bg-rf-pill-hover"];

/** "Call outcomes" / "Top failure reasons": a count under the title and a bar per label. */
export function BreakdownCard({ kind, calls }: { kind: "outcomes" | "failures"; calls: CallRow[] }) {
  const failures = calls.filter((c) => c.status !== "connected" && c.status !== "dispatched");
  const rows =
    kind === "outcomes"
      ? tally(calls, (c) => (c.outcome ? OUTCOME_LABELS[c.outcome] ?? c.outcome : c.status === "connected" ? "No outcome" : null))
      : tally(failures, (c) => c.failureReason ?? STATUS_LABELS[c.status]);
  const total = kind === "outcomes" ? calls.length : failures.length;
  const max = Math.max(...rows.map((r) => r.count), 1);

  return (
    <Card className="flex min-h-[18.75rem] flex-col p-3">
      <div className="px-1">
        <h3 className="text-[0.8438rem] font-medium text-rf-ink">{kind === "outcomes" ? "Call outcomes" : "Top failure reasons"}</h3>
        <p className="mt-0.5 text-[0.7813rem] text-rf-muted">
          {total} {kind === "outcomes" ? "attempts" : "total failures"}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="flex flex-1 items-center justify-center text-[0.8125rem] text-rf-ink-2">{kind === "outcomes" ? "No call outcomes for this period" : "No failure reasons for this period"}</p>
      ) : (
        <ul className="mt-5 space-y-3.5 px-1">
          {rows.slice(0, 6).map((r, i) => (
            <li key={r.key} className="group">
              <div className="mb-1.5 flex items-baseline justify-between text-[0.7813rem]">
                <span className="text-rf-ink-2">{r.key}</span>
                <span className="tabular-nums text-rf-muted">
                  {r.count} <span className="text-rf-subtle">· {Math.round((r.count / Math.max(total, 1)) * 100)}%</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-rf-tile">
                <motion.span
                  className={`block h-full origin-left rounded-full ${kind === "failures" ? "bg-rf-bad/70" : BAR_TONES[i] ?? BAR_TONES[5]} transition-opacity group-hover:opacity-80`}
                  style={{ width: `${(r.count / max) * 100}%` }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: 0.1 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export type Group = { key: string; calls: CallRow[] };

export function groupBy(calls: CallRow[], keyOf: (c: CallRow) => string | null): Group[] {
  const map = new Map<string, CallRow[]>();
  for (const c of calls) {
    const k = keyOf(c);
    if (k) map.set(k, [...(map.get(k) ?? []), c]);
  }
  return [...map.entries()].map(([key, list]) => ({ key, calls: list })).sort((a, b) => b.calls.length - a.calls.length);
}

export const GROUP_COLUMNS = ["Calls", "Connected", "Pick-up rate", "Avg duration", "Minutes", "Interested"] as const;
export type GroupColumn = (typeof GROUP_COLUMNS)[number];

function cell(group: Group, col: GroupColumn): string {
  const k = kpis(group.calls);
  switch (col) {
    case "Calls":
      return String(k.attempted);
    case "Connected":
      return String(k.connected);
    case "Pick-up rate":
      return `${Math.round(k.pickupRate * 100)}%`;
    case "Avg duration":
      return clock(k.avgDuration);
    case "Minutes":
      return String(k.totalMinutes);
    case "Interested":
      return String(group.calls.filter((c) => c.outcome === "interested").length);
  }
}

/** A table of groups (agents, campaigns, sources...) with the same columns as the KPI tiles. */
export function GroupTable({ name, groups, columns = [...GROUP_COLUMNS], emptyTitle }: { name: string; groups: Group[]; columns?: GroupColumn[]; emptyTitle: string }) {
  const router = useRouter();
  const toast = useToast();
  if (groups.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={BarChart3}
          tone="muted"
          title={emptyTitle}
          text="No data available for the selected filters."
          actions={
            <>
              <Button variant="outline" size="lg" onClick={() => router.back()}>Go back</Button>
              <Button size="lg" onClick={() => { router.refresh(); toast("Refreshed"); }}>Refresh</Button>
            </>
          }
        />
      </Card>
    );
  }
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-[0.8125rem]">
        <thead>
          <tr className="border-b border-rf-line text-left text-rf-muted">
            <th className="px-5 py-3.5 font-normal">{name}</th>
            {columns.map((c) => <th key={c} className="px-4 py-3.5 text-right font-normal">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((g, i) => (
            <motion.tr key={g.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="border-b border-rf-line last:border-0 hover:bg-rf-tile">
              <td className="px-5 py-3.5 text-rf-ink">{g.key}</td>
              {columns.map((c) => <td key={c} className="px-4 py-3.5 text-right tabular-nums text-rf-ink-2">{cell(g, c)}</td>)}
            </motion.tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** "Agents overview" and "Campaign overview" under the Overview charts. */
export function GroupTables({ calls }: { calls: CallRow[] }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2.5 text-[0.8438rem] font-medium text-rf-ink">Agents overview</h3>
        <GroupTable name="Agent" groups={groupBy(calls, (c) => c.agentName)} emptyTitle="No agent data" />
      </section>
      <section>
        <h3 className="mb-2.5 text-[0.8438rem] font-medium text-rf-ink">Campaign overview</h3>
        <GroupTable name="Campaign" groups={groupBy(calls, (c) => c.campaign)} emptyTitle="No campaign data" />
      </section>
    </div>
  );
}
