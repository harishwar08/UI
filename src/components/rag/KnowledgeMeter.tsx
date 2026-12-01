"use client";

import { useEffect, useState } from "react";

import type { AgentKnowledgeStatus } from "@/lib/cartesia/agent-knowledge";
import type { KnowledgeItemUsage } from "@/lib/voice/knowledge-bundle";

type Props = {
  aiEmployeeId: string;
  // Changes whenever a document is added, edited or removed, so the meter re-reads.
  refreshKey: string;
  // Hears each status the meter reads, so the uploader can warn about the limit from the same numbers.
  onStatus?: (status: AgentKnowledgeStatus | null) => void;
};

const number = (n: number) => n.toLocaleString("en-IN");

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function sentLabel(item: KnowledgeItemUsage): { text: string; className: string } {
  if (item.sent === "all") return { text: "Agent has all of it", className: "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300" };
  if (item.sent === "part") {
    return {
      text: `Last ${number(item.chars - item.sentChars)} characters left out`,
      className: "border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300",
    };
  }
  return { text: "Left out", className: "border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300" };
}

function AgentState({ status, syncing, onSync }: { status: AgentKnowledgeStatus; syncing: boolean; onSync: () => void }) {
  if (status.state === "not_linked") {
    return (
      <p className="text-xs text-amber-800 dark:text-amber-300">
        Not published yet: these documents reach calls once you publish this agent.
      </p>
    );
  }
  if (status.state === "live_only") {
    return <p className="text-xs text-muted">Sync runs on the live site: this copy of the platform does not change the agent.</p>;
  }
  if (status.state === "failed" || status.state === "out_of_date") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-red-700 dark:text-red-300">
          {status.state === "failed"
            ? `Sync failed: ${status.reason}.`
            : "Your agent does not have the latest documents."}{" "}
          Calls use what the agent had before.
        </p>
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="shrink-0 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-accent disabled:opacity-60"
        >
          {syncing ? "Syncing…" : "Sync now"}
        </button>
      </div>
    );
  }
  return (
    <p className="text-xs text-emerald-800 dark:text-emerald-300">
      {status.syncedAt ? `Synced to your agent at ${time(status.syncedAt)}` : "Synced to your agent"} ·{" "}
      {number(status.chars)} characters in its instructions
    </p>
  );
}

/**
 * What the agent knows: the platform writes the knowledge base into the Cartesia agent's own
 * instructions, up to a size limit, and keeps it in step with every change. This shows owners
 * whether that worked and what, if anything, is left out, item by item.
 */
export function KnowledgeMeter({ aiEmployeeId, refreshKey, onStatus }: Props) {
  const [status, setStatus] = useState<AgentKnowledgeStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);

  async function syncNow() {
    setSyncing(true);
    try {
      const res = await fetch("/api/rag/knowledge-usage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiEmployeeId }),
      });
      if (res.ok) setStatus((await res.json()).agent ?? null);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/rag/knowledge-usage?aiEmployeeId=${aiEmployeeId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(
        (data) => {
          if (cancelled) return;
          setStatus(data.agent ?? null);
          setFailed(false);
        },
        () => !cancelled && setFailed(true)
      );
    return () => {
      cancelled = true;
    };
  }, [aiEmployeeId, refreshKey]);

  if (failed) return <p className="text-xs text-muted">Could not check what your agent knows right now.</p>;
  if (!status) return <div className="h-16 animate-pulse rounded-xl bg-background" aria-busy="true" />;

  const usage = status.usage;
  const over = usage ? usage.total > usage.limit : false;
  const percent = usage ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;
  const nearlyFull = !over && percent >= 90;
  const barColor = over ? "bg-red-500" : nearlyFull ? "bg-amber-500" : "bg-accent";
  const alarm = over || status.state === "failed" || status.state === "out_of_date";

  return (
    <div
      className={`space-y-3 rounded-xl border p-4 ${
        alarm ? "border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/40" : nearlyFull ? "border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/40" : "border-border bg-background"
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-ink">What your agent knows</p>
        {usage ? (
          <p className="text-xs text-muted">
            <span className="font-semibold text-ink">{number(usage.used)}</span> of {number(usage.limit)} characters ({percent}%)
          </p>
        ) : null}
      </div>

      <AgentState status={status} syncing={syncing} onSync={syncNow} />

      {usage ? (
        <>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-border"
            role="meter"
            aria-label="Knowledge the agent has"
            aria-valuemin={0}
            aria-valuemax={usage.limit}
            aria-valuenow={usage.used}
          >
            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${percent}%` }} />
          </div>

          {over ? (
            <p className="text-xs text-red-700 dark:text-red-300">
              Your knowledge base is {number(usage.total - usage.limit)} characters over the limit, so the agent does not get
              the end of it (marked below). Shorten or remove something, or move the most important facts into an earlier item.
            </p>
          ) : nearlyFull ? (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Nearly full: only {number(usage.limit - usage.used)} characters left. Anything added past that will not reach the agent.
            </p>
          ) : (
            <p className="text-xs text-muted">
              Everything fits. Items go to the agent oldest first, so if the knowledge base grows past the limit, the newest is
              cut off first.
            </p>
          )}

          {usage.items.length > 1 || over ? (
            <ul className="space-y-1.5">
              {usage.items.map((item) => {
                const label = sentLabel(item);
                return (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate text-foreground">
                      {item.name} <span className="text-muted">· {number(item.chars)} characters</span>
                    </span>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 font-semibold ${label.className}`}>{label.text}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
