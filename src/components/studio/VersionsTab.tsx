"use client";

import { useEffect, useState } from "react";

import { SmallButton } from "@/components/studio/fields";
import type { StudioAgentView } from "@/lib/studio/load";
import type { VersionItem } from "@/lib/studio/versions";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * The last ten published versions. Restoring copies one into the draft, replacing unsaved and
 * unpublished edits; callers keep hearing the live version until the owner publishes.
 */
export function VersionsTab({
  employeeId,
  revision,
  hasChanges,
  publishedBefore,
  reloadKey,
  onRestored,
}: {
  employeeId: string;
  revision: number;
  hasChanges: boolean;
  // Published before versions were kept, so the list starts at the next publish.
  publishedBefore: boolean;
  reloadKey: number;
  // `shared`: how many items shared with the other agents the restore changed.
  onRestored: (view: StudioAgentView, shared: number) => void;
}) {
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    fetch(`/api/studio/agents/${employeeId}/versions`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stopped) return;
        if (Array.isArray(data?.versions)) setVersions(data.versions);
        else setError("Couldn't load the versions. Reload to try again.");
      })
      .catch(() => !stopped && setError("Couldn't load the versions. Reload to try again."));
    return () => {
      stopped = true;
    };
  }, [employeeId, reloadKey]);

  async function restore(version: VersionItem) {
    const question = version.live
      ? "Put the draft back to the version callers hear? Changes that aren't live are lost."
      : `Copy version ${version.number} into the draft?${hasChanges ? " Changes that aren't live are lost." : ""} Callers keep hearing the live version until you go live.`;
    if (!window.confirm(question)) return;
    setBusy(version.id);
    setError("");
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: version.id, revision }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.view) return setError(data?.error ?? "Couldn't restore it. Try again.");
      onRestored(data.view, typeof data.shared === "number" ? data.shared : 0);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Every publish is kept here. Restoring copies a version into the draft; callers keep hearing the live one until you publish.
      </p>
      {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      {!versions && !error ? <p className="text-sm text-muted">Loading…</p> : null}
      {versions && !versions.length ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted">
          {publishedBefore ? "Versions are kept from your next publish on." : "Nothing published yet. Each publish is kept here, so you can go back to it."}
        </p>
      ) : null}
      {versions?.length ? (
        <ol className="space-y-2">
          {versions.map((v) => (
            <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  Version {v.number}
                  {v.live ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">On calls</span>
                  ) : null}
                </p>
                <p className="text-xs text-muted">
                  {when(v.publishedAt)}
                  {v.by ? ` · ${v.by}` : ""}
                </p>
                {v.summary ? <p className="text-sm text-foreground">{v.summary}</p> : null}
              </div>
              {!v.live || hasChanges ? (
                <SmallButton onClick={() => restore(v)} disabled={busy !== null}>
                  {busy === v.id ? "Restoring…" : v.live ? "Go back to this" : "Restore"}
                </SmallButton>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
