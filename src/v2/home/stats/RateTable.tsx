"use client";

import { Megaphone } from "lucide-react";
import { motion } from "motion/react";

import { Card } from "../../analytics/kit";
import { AgentAvatar } from "../../ui/Avatar";
import { percent, type RateRow } from "./stats";

/** A thin track with the share filled in, and the percent beside it (blank when nothing was called). */
function RateBar({ part, whole, delay }: { part: number; whole: number; delay: number }) {
  const value = percent(part, whole);
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-rf-pill">
        {whole > 0 && (
          <motion.span
            className="block h-full origin-left rounded-full bg-rf-brand"
            style={{ width: `${value}%` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
          />
        )}
      </div>
      <span className="w-9 text-right text-[0.8125rem] font-medium tabular-nums text-rf-ink">{whole > 0 ? `${value}%` : ""}</span>
    </div>
  );
}

function RateList({ heading, rows, empty, kind }: { heading: string; rows: RateRow[]; empty: string; kind: "agent" | "campaign" }) {
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-5 border-b border-rf-line pb-2.5 text-[0.75rem] font-medium text-rf-muted">
        <span>{heading}</span>
        <span>Connected</span>
        <span>Interested</span>
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-[0.8125rem] text-rf-muted">{empty}</p>
      ) : (
        <ul>
          {rows.map((r, i) => (
            <li key={r.key} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-5 border-b border-rf-line py-3.5 last:border-b-0">
              <div className="flex min-w-0 items-center gap-3">
                {kind === "agent" ? (
                  <AgentAvatar seed={r.key} name={r.label} />
                ) : (
                  <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-rf-tile text-rf-muted">
                    <Megaphone className="size-3.5" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-[0.875rem] text-rf-ink">{r.label}</p>
                  <p className="mt-0.5 text-[0.75rem] text-rf-muted">{r.calls === 0 ? "No calls yet" : `${r.calls} ${r.calls === 1 ? "call" : "calls"} this month`}</p>
                </div>
              </div>
              <RateBar part={r.connected} whole={r.calls} delay={0.1 + i * 0.04} />
              <RateBar part={r.interested} whole={r.calls} delay={0.15 + i * 0.04} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Props = { byAgent: RateRow[]; byCampaign: RateRow[] };

/** "Connect and interest rate": per agent and per campaign, both as a share of calls made. */
export function RateTable({ byAgent, byCampaign }: Props) {
  return (
    <Card className="@container p-5">
      <h2 className="text-[0.9375rem] font-medium">Connect and interest rate</h2>
      <p className="mt-0.5 text-[0.8125rem] text-rf-muted">Both as a share of calls made this month, so the two columns compare directly.</p>
      <div className="mt-5 grid gap-8 @3xl:grid-cols-2 @3xl:gap-0">
        <div className="@3xl:pr-6">
          <RateList kind="agent" heading="Agent" rows={byAgent} empty="No agents yet" />
        </div>
        <div className="@3xl:border-l @3xl:border-rf-line @3xl:pl-6">
          <RateList kind="campaign" heading="Campaign" rows={byCampaign} empty="No campaigns or calls yet" />
        </div>
      </div>
    </Card>
  );
}
