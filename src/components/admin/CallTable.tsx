"use client";

import Link from "next/link";
import { Fragment, useState } from "react";

import type { AdminCall } from "@/lib/admin/activity";
import { dateTime, duration, label, rupees } from "@/lib/admin/format";

const TONE: Record<string, string> = {
  connected: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  dispatched: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  failed: "bg-red-500/10 text-red-300 border-red-500/30",
};
const STATUS_LABEL: Record<string, string> = { connected: "Answered", dispatched: "In progress", no_answer: "No answer", busy: "Busy", failed: "Failed" };

/** Calls, newest first. A row opens to show the summary and the full transcript. */
export function CallTable({ calls, showAccount = true }: { calls: AdminCall[]; showAccount?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!calls.length) return <p className="rounded-lg border border-dashed border-neutral-700 bg-neutral-900 px-4 py-6 text-center text-sm text-neutral-400">No calls here yet.</p>;

  const columns = showAccount ? 7 : 6;
  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-neutral-800 bg-neutral-800/40">
          <tr className="text-left text-xs uppercase tracking-wider text-neutral-400">
            <th className="px-4 py-2.5 font-medium">When</th>
            {showAccount && <th className="px-4 py-2.5 font-medium">Account</th>}
            <th className="px-4 py-2.5 font-medium">Lead</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Outcome</th>
            <th className="px-4 py-2.5 font-medium">Length</th>
            <th className="px-4 py-2.5 font-medium">Charged</th>
          </tr>
        </thead>
        <tbody>
          {calls.map((call) => {
            const isOpen = open === call.id;
            return (
              <Fragment key={call.id}>
                <tr
                  className={`cursor-pointer border-b border-neutral-800/70 hover:bg-neutral-800/40 ${isOpen ? "bg-neutral-800/40" : ""}`}
                  onClick={() => setOpen(isOpen ? null : call.id)}
                >
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-neutral-300">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? "Hide" : "Show"} call details`}
                      className="mr-2 inline-block w-3 text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500"
                    >
                      {isOpen ? "▾" : "▸"}
                    </button>
                    {dateTime(call.createdAt)}
                  </td>
                  {showAccount && (
                    <td className="px-4 py-3">
                      <Link href={`/admin/accounts/${call.businessId}`} onClick={(e) => e.stopPropagation()} className="font-medium text-neutral-100 underline-offset-2 hover:underline">
                        {call.businessName}
                      </Link>
                    </td>
                  )}
                  <td className="px-4 py-3 text-neutral-300">
                    {call.leadName ?? "—"}
                    {call.leadPhone && <div className="text-xs text-neutral-400 tabular-nums">{call.leadPhone}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${TONE[call.status] ?? "bg-amber-500/10 text-amber-300 border-amber-500/30"}`}>
                      {STATUS_LABEL[call.status] ?? label(call.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-neutral-300">{label(call.outcome)}</td>
                  <td className="px-4 py-3 tabular-nums text-neutral-300">{duration(call.durationSeconds)}</td>
                  <td className="px-4 py-3 tabular-nums text-neutral-300">{rupees(call.chargePaise)}</td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-neutral-800 bg-neutral-800/40">
                    <td colSpan={columns} className="px-4 pb-4 pt-1">
                      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                        <div className="min-w-0 space-y-2 text-sm">
                          <div>
                            <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">Summary</div>
                            <p className="mt-1 text-neutral-200">{call.summary ?? "No summary."}</p>
                          </div>
                          {call.sentiment && (
                            <p className="text-neutral-400">
                              Mood: <span className="text-neutral-100">{label(call.sentiment)}</span>
                            </p>
                          )}
                          {call.failureReason && <p className="text-red-300">Why it failed: {call.failureReason}</p>}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium uppercase tracking-wider text-neutral-400">Transcript</div>
                          {call.transcript.length ? (
                            <ol className="mt-1 max-h-80 space-y-1.5 overflow-y-auto rounded-md border border-neutral-800 bg-neutral-900 p-3 text-sm">
                              {call.transcript.map((line, i) => (
                                <li key={i} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
                                  <span className={`text-xs font-semibold ${line.role === "Agent" ? "text-sky-300" : "text-neutral-400"}`}>{line.role}</span>
                                  <span className="text-neutral-200">{line.text}</span>
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="mt-1 text-sm text-neutral-400">No transcript.</p>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
