"use client";

import { useState } from "react";

import { Conversation } from "@/components/studio/TestPanel";
import { SmallButton, input } from "@/components/studio/fields";
import type { AgentConfig } from "@/lib/studio/agent-config";
import { CHECK_LIMITS, MAX_CHECKS, checkState, type AgentCheck, type CheckRun } from "@/lib/studio/check-list";

type Draft = { id: string | null; name: string; scenario: string; expected: string };

const EMPTY: Draft = { id: null, name: "", scenario: "", expected: "" };

function newId(): string {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const BADGE = {
  passed: { label: "Passed", tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" },
  failed: { label: "Failed", tone: "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300" },
  stale: { label: "Ran on an earlier version", tone: "bg-background text-muted" },
  not_run: { label: "Not run yet", tone: "bg-background text-muted" },
};

/**
 * Checks: what the owner wants to be sure of before publishing. Each is a caller scenario and what
 * the agent should do; running one has an AI caller talk to the current draft (unsaved edits
 * included) and judges the conversation. Saving a check doesn't change the draft.
 */
export function ChecksTab({
  employeeId,
  agentName,
  config,
  hash,
  checks,
  onChange,
}: {
  employeeId: string;
  agentName: string;
  config: AgentConfig;
  hash: string;
  checks: AgentCheck[] | null;
  onChange: (checks: AgentCheck[]) => void;
}) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const [running, setRunning] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(next: AgentCheck[]): Promise<boolean> {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/checks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checks: next }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.checks)) {
        setError(data?.error ?? "Couldn't save the test cases.");
        return false;
      }
      onChange(data.checks);
      return true;
    } catch {
      setError("Could not reach the server. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    if (!editing || !checks) return;
    const item: AgentCheck = {
      id: editing.id ?? newId(),
      name: editing.name.trim(),
      scenario: editing.scenario.trim(),
      expected: editing.expected.trim(),
      lastRun: null,
    };
    const next = editing.id ? checks.map((c) => (c.id === editing.id ? { ...item, lastRun: c.lastRun } : c)) : [...checks, item];
    if (await save(next)) setEditing(null);
  }

  async function run(ids: string[]) {
    setError("");
    let current = checks ?? [];
    for (const id of ids) {
      setRunning((r) => [...r, id]);
      try {
        const res = await fetch(`/api/studio/agents/${employeeId}/checks/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ check: id, config }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.run) {
          setError(data?.errors?.[0]?.message ?? data?.error ?? "Couldn't run the test case.");
          break;
        }
        const result = data.run as CheckRun;
        current = current.map((c) => (c.id === id ? { ...c, lastRun: result } : c));
        onChange(current);
      } catch {
        setError("Could not reach the server. Try again.");
        break;
      } finally {
        setRunning((r) => r.filter((x) => x !== id));
      }
    }
  }

  if (!checks) return <p className="text-sm text-muted">Loading checks…</p>;

  const states = checks.map((c) => checkState(c, hash));
  const passed = states.filter((s) => s === "passed").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">
          Write what a caller might do and what {agentName} should do then. Running a test case has an AI caller talk to your current draft, unsaved
          changes included, and says whether it passed.
        </p>
        {checks.length ? (
          <SmallButton onClick={() => run(checks.map((c) => c.id))} disabled={running.length > 0}>
            {running.length ? "Running…" : `Run all ${checks.length}`}
          </SmallButton>
        ) : null}
      </div>

      {checks.length ? (
        <p className="text-sm font-semibold text-ink">
          {passed} of {checks.length} passing on this version
        </p>
      ) : null}

      <ul className="space-y-3">
        {checks.map((check, i) => {
          const badge = BADGE[states[i]];
          const isRunning = running.includes(check.id);
          return (
            <li key={check.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 font-semibold text-ink">{check.name}</p>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${isRunning ? "bg-background text-muted" : badge.tone}`}>
                  {isRunning ? "Running…" : badge.label}
                </span>
              </div>
              <p className="mt-2 text-sm text-foreground">
                <span className="text-muted">The caller: </span>
                {check.scenario}
              </p>
              <p className="mt-1 text-sm text-foreground">
                <span className="text-muted">{agentName} should: </span>
                {check.expected}
              </p>
              {check.lastRun?.reason ? <p className="mt-2 text-sm text-muted">{check.lastRun.reason}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <SmallButton onClick={() => run([check.id])} disabled={running.length > 0}>
                  Run
                </SmallButton>
                {check.lastRun?.transcript.length ? (
                  <SmallButton onClick={() => setOpen(open === check.id ? null : check.id)}>{open === check.id ? "Hide the conversation" : "See the conversation"}</SmallButton>
                ) : null}
                <SmallButton onClick={() => setEditing({ id: check.id, name: check.name, scenario: check.scenario, expected: check.expected })} disabled={saving}>
                  Edit
                </SmallButton>
                <SmallButton onClick={() => save(checks.filter((c) => c.id !== check.id))} disabled={saving || isRunning}>
                  Delete
                </SmallButton>
              </div>
              {open === check.id && check.lastRun ? (
                <div className="mt-3 rounded-lg border border-border bg-surface p-3">
                  <Conversation lines={check.lastRun.transcript} agentName={agentName} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {editing ? (
        <div className="space-y-3 rounded-xl border border-border bg-background p-4">
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-ink">Name</span>
            <input
              value={editing.name}
              maxLength={CHECK_LIMITS.name}
              placeholder="Says the price is too high"
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className={input}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-ink">What the caller does</span>
            <textarea
              value={editing.scenario}
              rows={3}
              maxLength={CHECK_LIMITS.scenario}
              placeholder="Asks the price of a 2BHK, then says it's too expensive and they'll think about it."
              onChange={(e) => setEditing({ ...editing, scenario: e.target.value })}
              className={`${input} resize-y`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-ink">What {agentName} should do</span>
            <textarea
              value={editing.expected}
              rows={3}
              maxLength={CHECK_LIMITS.expected}
              placeholder="Gives only prices from our documents, doesn't argue, and offers a site visit."
              onChange={(e) => setEditing({ ...editing, expected: e.target.value })}
              className={`${input} resize-y`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <SmallButton onClick={() => setEditing(null)}>Cancel</SmallButton>
            <SmallButton onClick={submit} disabled={saving || !editing.scenario.trim() || !editing.expected.trim()}>
              {saving ? "Saving…" : "Save test case"}
            </SmallButton>
          </div>
        </div>
      ) : checks.length < MAX_CHECKS ? (
        <SmallButton onClick={() => setEditing(EMPTY)}>Add a test case</SmallButton>
      ) : (
        <p className="text-sm text-muted">That&apos;s the most test cases an agent can have.</p>
      )}

      {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
    </div>
  );
}
