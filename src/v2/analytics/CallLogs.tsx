"use client";

import { ArrowDown, Check, Columns2, Download, Logs, MoreHorizontal, RefreshCw, Link2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { IconButton } from "../ui/Button";
import { PillTabs } from "../ui/PillTabs";
import { useToast } from "../ui/Toast";
import { CallDrawer } from "./CallDrawer";
import { Bone, Card, EmptyState, PopPanel, useBriefLoading, useDismiss } from "./kit";
import { DocsAndAgents } from "./TabPanels";
import { clock, dateTime, endTime, OUTCOME_LABELS, STATUS_LABELS, type CallRow } from "./types";

type Col = { key: string; label: string; width: string; read: (c: CallRow) => string };

const COLUMNS: Col[] = [
  { key: "type", label: "Call Type", width: "w-[6.875rem]", read: (c) => c.callType },
  { key: "interaction", label: "Interaction ID", width: "w-[8.75rem]", read: (c) => (c.interactionId ?? c.attemptId).slice(-12) },
  { key: "user", label: "User identifier", width: "w-[9.375rem]", read: (c) => c.phone },
  { key: "name", label: "User name", width: "w-[8.75rem]", read: (c) => c.leadName },
  { key: "duration", label: "Duration", width: "w-[6.25rem]", read: (c) => clock(c.duration) },
  { key: "start", label: "Start Time", width: "w-[9.375rem]", read: (c) => dateTime(c.createdAt) },
  { key: "attempted", label: "Attempted At", width: "w-[9.375rem]", read: (c) => dateTime(c.createdAt) },
  { key: "end", label: "End Time", width: "w-[9.375rem]", read: (c) => dateTime(endTime(c)) },
  { key: "status", label: "Status", width: "w-[7.5rem]", read: (c) => STATUS_LABELS[c.status] },
  { key: "outcome", label: "Outcome", width: "w-[9.375rem]", read: (c) => (c.outcome ? OUTCOME_LABELS[c.outcome] ?? c.outcome : "—") },
  { key: "agent", label: "Agent", width: "w-[7.5rem]", read: (c) => c.agentName },
  { key: "campaign", label: "Campaign", width: "w-[11.25rem]", read: (c) => c.campaign ?? "—" },
];

const PAGE = 25;

function csvOf(rows: CallRow[], cols: Col[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(c.read(r))).join(","))].join("\n");
}

function StatusDot({ call }: { call: CallRow }) {
  const tone = call.status === "connected" ? "bg-rf-good" : call.status === "no_answer" || call.status === "dispatched" ? "bg-rf-subtle" : "bg-rf-bad";
  return <span className={`mr-2 inline-block size-1.5 rounded-full align-middle ${tone}`} />;
}

function Menu({ onRefresh }: { onRefresh: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const toast = useToast();
  return (
    <div ref={ref} className="relative">
      <IconButton label="More" onClick={() => setOpen((o) => !o)}><MoreHorizontal className="size-4" /></IconButton>
      <PopPanel open={open} align="right" className="w-[11.25rem]">
        <button type="button" onClick={() => { onRefresh(); setOpen(false); }} className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-[0.8125rem] hover:bg-rf-tile-hover"><RefreshCw className="size-4" />Refresh</button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(window.location.href).then(() => toast("Link copied"), () => toast("Could not copy the link", "error"));
            setOpen(false);
          }}
          className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-[0.8125rem] hover:bg-rf-tile-hover"
        >
          <Link2 className="size-4" />Copy link
        </button>
      </PopPanel>
    </div>
  );
}

function ColumnMenu({ hidden, onChange }: { hidden: string[]; onChange: (h: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <IconButton label="Columns" onClick={() => setOpen((o) => !o)}><Columns2 className="size-4" /></IconButton>
      <PopPanel open={open} align="right" className="rf-scroll max-h-[21.25rem] w-[12.5rem] overflow-y-auto">
        {COLUMNS.map((c) => {
          const on = !hidden.includes(c.key);
          return (
            <button key={c.key} type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => onChange(on ? [...hidden, c.key] : hidden.filter((h) => h !== c.key))} className="flex h-9 w-full items-center justify-between rounded-xl px-2.5 text-[0.8125rem] hover:bg-rf-tile-hover">
              {c.label}
              <span className={`flex size-4 items-center justify-center rounded-[0.3125rem] border ${on ? "border-rf-ink bg-rf-ink text-white" : "border-rf-line-strong"}`}>{on && <Check className="size-3" />}</span>
            </button>
          );
        })}
      </PopPanel>
    </div>
  );
}

/** Call Logs: every call as a row (connected only, or all), newest first; a row opens its detail drawer. */
export function CallLogs({ calls, loadKey }: { calls: CallRow[]; loadKey: string }) {
  const [scope, setScope] = useState<"connected" | "all">("connected");
  const [asc, setAsc] = useState(false);
  const [hidden, setHidden] = useState<string[]>(["name", "agent", "campaign"]);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const router = useRouter();
  const loading = useBriefLoading(`${loadKey}|${scope}|${refreshKey}`, 600);
  const cols = COLUMNS.filter((c) => !hidden.includes(c.key));
  const rows = calls
    .filter((c) => scope === "all" || c.status === "connected")
    .sort((a, b) => (asc ? 1 : -1) * (Date.parse(a.createdAt) - Date.parse(b.createdAt)));
  const shown = rows.slice(0, limit);
  const openIndex = rows.findIndex((r) => r.id === openId);

  const download = () => {
    const url = URL.createObjectURL(new Blob([csvOf(rows, cols)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `call-logs-${scope}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <PillTabs framed value={scope} onChange={setScope} tabs={[{ value: "connected", label: "Connected" }, { value: "all", label: "All" }]} />
        <div className="flex items-center gap-1">
          <ColumnMenu hidden={hidden} onChange={setHidden} />
          <IconButton label="Download CSV" onClick={download} disabled={rows.length === 0}><Download className="size-4" /></IconButton>
          <Menu onRefresh={() => { setRefreshKey((k) => k + 1); router.refresh(); }} />
        </div>
      </div>
      {!loading && rows.length === 0 ? (
        <EmptyState icon={Logs} tone="brand" title="No call logs" text="No data available for the selected filters." actions={<DocsAndAgents />} />
      ) : (
        <Card className="rf-scroll overflow-x-auto">
          <table className="w-full min-w-max text-[0.8125rem]">
            <thead>
              <tr className="border-b border-rf-line text-left text-rf-ink-2">
                {cols.map((c) => (
                  <th key={c.key} className={`${c.width} whitespace-nowrap px-4 py-4 font-normal`}>
                    {c.key === "start" ? (
                      <button type="button" onClick={() => setAsc((v) => !v)} className="inline-flex items-center gap-1.5 hover:text-rf-ink" aria-label={`Sort by start time, ${asc ? "oldest" : "newest"} first`}>
                        {c.label}
                        <motion.span animate={{ rotate: asc ? 180 : 0 }}><ArrowDown className="size-3.5" /></motion.span>
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 7 }, (_, i) => (
                    <tr key={i} className="border-b border-rf-line last:border-0">
                      {cols.map((c) => <td key={c.key} className="px-4 py-[0.9375rem]"><Bone className="h-[1.125rem] w-[80%]" /></td>)}
                    </tr>
                  ))
                : (
                  <AnimatePresence initial>
                    {shown.map((r, i) => (
                      <motion.tr
                        key={r.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i, 12) * 0.025 }}
                        onClick={() => setOpenId(r.id)}
                        className={`cursor-pointer border-b border-rf-line transition-colors last:border-0 hover:bg-rf-tile ${openId === r.id ? "bg-rf-brand-softer" : ""}`}
                      >
                        {cols.map((c) => (
                          <td key={c.key} className="whitespace-nowrap px-4 py-3.5 tabular-nums text-rf-ink">
                            {c.key === "status" && <StatusDot call={r} />}
                            {c.read(r)}
                          </td>
                        ))}
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                )}
            </tbody>
          </table>
          {!loading && rows.length > limit && (
            <div className="flex justify-center border-t border-rf-line py-3">
              <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="rounded-full px-3 py-1.5 text-[0.7813rem] text-rf-ink-2 hover:bg-rf-pill">Load {Math.min(PAGE, rows.length - limit)} more</button>
            </div>
          )}
        </Card>
      )}
      <CallDrawer
        call={openIndex >= 0 ? rows[openIndex]! : null}
        onClose={() => setOpenId(null)}
        onPrev={openIndex > 0 ? () => setOpenId(rows[openIndex - 1]!.id) : undefined}
        onNext={openIndex >= 0 && openIndex < rows.length - 1 ? () => setOpenId(rows[openIndex + 1]!.id) : undefined}
      />
    </div>
  );
}
