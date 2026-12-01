"use client";

import { MessagesSquare, Signal, Wrench } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { rise } from "../motion";
import { ButtonLink } from "../ui/Button";
import { Card, EmptyState } from "./kit";
import { addDays, daysBetween, inRange, kpis, startOfDay, type DateRange } from "./metrics";
import { StackedBars, type StackColumn } from "./StackedBars";
import { clock, STATUS_LABELS, type CallRow, type CallStatus } from "./types";

export function DocsAndAgents({ primary = "Go to My Agents", href = "/dashboard/agents" }: { primary?: string; href?: string }) {
  return (
    <>
      <ButtonLink href="/docs" variant="outline" size="lg">Read docs</ButtonLink>
      <ButtonLink href={href} size="lg">{primary}</ButtonLink>
    </>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl px-4 py-4">
      <p className="text-[0.8125rem] text-rf-ink-2">{label}</p>
      <p className="mt-2 text-[1.3125rem] tabular-nums tracking-[-0.01em]">{value}</p>
      {sub && <p className="mt-0.5 text-[0.75rem] text-rf-muted">{sub}</p>}
    </div>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return (
    <motion.div initial="hidden" animate="show" className="space-y-5">
      {Array.isArray(children)
        ? children.map((c, i) => <motion.div key={i} variants={rise} custom={i}>{c}</motion.div>)
        : <motion.div variants={rise} custom={0}>{children}</motion.div>}
    </motion.div>
  );
}

const STATUS_COLORS: Record<Exclude<CallStatus, "dispatched">, string> = {
  connected: "var(--color-rf-brand)",
  no_answer: "#93acef",
  busy: "#e2b96a",
  failed: "#e08a85",
};

const DAY_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

function dayColumns(calls: CallRow[], range: DateRange): StackColumn[] {
  const n = Math.min(daysBetween(range), 92);
  const first = startOfDay(addDays(range.to, -(n - 1)));
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(first, i);
    const slice = inRange(calls, { from: day, to: new Date(addDays(day, 1).getTime() - 1) });
    const values: Record<string, number> = {};
    for (const c of slice) values[c.status] = (values[c.status] ?? 0) + 1;
    return { key: day.toISOString(), label: DAY_FMT.format(day), values };
  });
}

/** Connectivity: how many calls got through, and why the rest did not, day by day. */
export function Connectivity({ calls, range }: { calls: CallRow[]; range: DateRange }) {
  if (calls.length === 0) {
    return <EmptyState icon={Signal} tone="good" title="No connection attempts in range" text="No calls were attempted for this date range and filters." actions={<DocsAndAgents />} />;
  }
  const k = kpis(calls);
  const by = (s: CallStatus) => calls.filter((c) => c.status === s).length;
  return (
    <Panel>
      <Card className="grid grid-cols-2 p-3 sm:grid-cols-5">
        <Stat label="Attempted" value={String(k.attempted)} />
        <Stat label="Connected" value={String(k.connected)} sub={`${Math.round(k.pickupRate * 100)}% picked up`} />
        <Stat label="No answer" value={String(by("no_answer"))} />
        <Stat label="Busy" value={String(by("busy"))} />
        <Stat label="Failed" value={String(by("failed"))} />
      </Card>
      <Card className="p-5">
        <h3 className="mb-4 text-[0.8438rem] font-medium">Attempts by day</h3>
        <StackedBars
          columns={dayColumns(calls, range)}
          series={(Object.keys(STATUS_COLORS) as Array<keyof typeof STATUS_COLORS>).map((s) => ({ key: s, label: STATUS_LABELS[s], color: STATUS_COLORS[s] }))}
        />
      </Card>
    </Panel>
  );
}

const SENTIMENT: Array<{ key: "positive" | "neutral" | "negative"; label: string; color: string }> = [
  { key: "positive", label: "Positive", color: "var(--color-rf-good)" },
  { key: "neutral", label: "Neutral", color: "#c9c9c3" },
  { key: "negative", label: "Negative", color: "var(--color-rf-bad)" },
];

/** Engagement: how long and how lively the conversations were, their mood and what people asked. */
export function Engagement({ calls }: { calls: CallRow[] }) {
  const talks = calls.filter((c) => c.status === "connected");
  if (talks.length === 0) {
    return <EmptyState icon={MessagesSquare} tone="warn" title="No conversations in range" text="No calls were attempted for this date range and filters." actions={<DocsAndAgents />} />;
  }
  const k = kpis(talks);
  const turns = talks.reduce((s, c) => s + c.turns.length, 0) / talks.length;
  const sentiment = SENTIMENT.map((s) => ({ ...s, count: talks.filter((c) => c.sentiment === s.key).length }));
  const scored = Math.max(1, sentiment.reduce((s, x) => s + x.count, 0));
  const topicCounts = new Map<string, number>();
  for (const t of talks.flatMap((c) => c.topics)) topicCounts.set(t, (topicCounts.get(t) ?? 0) + 1);
  const topics = [...topicCounts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count).slice(0, 12);

  return (
    <Panel>
      <Card className="grid grid-cols-2 p-3 sm:grid-cols-4">
        <Stat label="Conversations" value={String(talks.length)} />
        <Stat label="Avg call duration" value={clock(k.avgDuration)} />
        <Stat label="Avg messages" value={turns.toFixed(1)} />
        <Stat label="Agent reply time" value={`${k.latencyMs} ms`} />
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-[0.8438rem] font-medium">Sentiment</h3>
          <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-rf-tile">
            {sentiment.map((s, i) =>
              s.count ? (
                <motion.span key={s.key} className="h-full origin-left" style={{ width: `${(s.count / scored) * 100}%`, background: s.color }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6, delay: i * 0.08 }} />
              ) : null,
            )}
          </div>
          <ul className="mt-4 space-y-2 text-[0.7813rem]">
            {sentiment.map((s) => (
              <li key={s.key} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-rf-ink-2"><span className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>
                <span className="tabular-nums text-rf-muted">{s.count}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h3 className="text-[0.8438rem] font-medium">What callers asked about</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {topics.length === 0 && <p className="text-[0.7813rem] text-rf-muted">No topics noted yet.</p>}
            {topics.map((t) => (
              <span key={t.key} className="rounded-full bg-rf-brand-softer px-3 py-1.5 text-[0.7813rem] text-rf-brand">
                {t.key} <span className="ml-1 text-rf-brand/60">{t.count}</span>
              </span>
            ))}
          </div>
        </Card>
      </div>
    </Panel>
  );
}

/** Tools: calls to the agent's tools. Our calls do not log tool use yet, so this is its empty state. */
export function Tools() {
  return (
    <EmptyState
      icon={Wrench}
      tone="brand"
      title="No tool calls in range"
      text="When your agent books a visit, sends a WhatsApp message or looks something up, each tool call shows up here."
      actions={<DocsAndAgents primary="Add tools to agent" />}
    />
  );
}
