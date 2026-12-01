"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";

/**
 * Deletes an agent from the Agents Studio list, after the owner confirms. What goes and what
 * stays is spelled out first (delete-agent.ts): the agent and its memory go; its calls, leads
 * and the credits they used stay.
 */
export function DeleteAgentButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    const confirmed = await confirm({
      title: `Are you sure you want to delete ${name}?`,
      message: (
        <>
          <p>
            {name} stops calling and is removed from everywhere: its script, voice, Agent Memory (facts, rules and documents) and
            versions. Its campaigns stop and its scheduled callbacks are cancelled.
          </p>
          <p className="mt-2">Its past calls, leads and the credits it used stay in Calls, Leads and Usage &amp; credits. This can&apos;t be undone.</p>
        </>
      ),
      confirmLabel: "Delete agent",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/agents/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Couldn't delete the agent. Try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        aria-label={`Delete ${name}`}
        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/40"
      >
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error ? <p className="mt-2 text-xs text-red-700 dark:text-red-300">{error}</p> : null}
    </>
  );
}
