"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * An agent made before the Studio, before its owner brings it in. Bringing it in copies what the
 * live agent says today into a draft; its calls don't change until the owner publishes.
 */
export function AdoptAgentCard({ employeeId, name, callsLastWeek }: { employeeId: string; name: string; callsLastWeek: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function adopt() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/adopt`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Couldn't bring this agent into the Studio. Try again.");
        return;
      }
      // The same address now opens the editor.
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-lg font-semibold text-ink">{name}</h1>
        <p className="mt-1 text-sm text-muted">
          {callsLastWeek.toLocaleString("en-IN")} call{callsLastWeek === 1 ? "" : "s"} in the last 7 days
        </p>
      </div>
      <p className="text-sm text-foreground">
        This agent was set up before the Studio. Open it here to edit its script, voice and settings. We copy what it says
        today into a draft. Its calls stay exactly as they are until you go live.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3 text-sm">
        <button
          type="button"
          onClick={adopt}
          disabled={busy}
          className="rounded-full bg-ink px-4 py-2 font-semibold text-surface transition hover:opacity-90 disabled:opacity-60"
        >
          {busy ? "Opening…" : "Edit in the Studio"}
        </button>
        <Link href="/dashboard/studio/agents" className="rounded-full border border-border px-4 py-2 font-semibold text-foreground">
          Back to agents
        </Link>
      </div>
    </div>
  );
}
