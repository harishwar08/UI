"use client";

import { useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";

export type CalendarSummary = {
  google_email: string | null;
  last_event_at: string | null;
  last_error: string | null;
  created_at: string;
};

type Props = {
  configured: boolean;
  canManage: boolean;
  initial: CalendarSummary | null;
  notice: { tone: "good" | "bad"; text: string } | null;
};

function formatWhen(value: string): string {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/** Connect the owner's Google Calendar, see how it's going, or disconnect it. */
export function GoogleCalendar({ configured, canManage, initial, notice }: Props) {
  const confirm = useConfirm();
  const [connection, setConnection] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function disconnect() {
    const confirmed = await confirm({
      title: "Disconnect Google Calendar?",
      message: "New visits won't be added to your calendar. Visits already there stay. You can connect again later.",
      confirmLabel: "Disconnect",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/integrations/google", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not disconnect.");
      setConnection(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {notice ? (
        <p
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "good" ? "border-accent/30 bg-accent-soft text-accent" : "border-warn/40 bg-warn/5 text-warn"
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      {connection ? (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Main calendar</p>
            <p className="mt-1 text-sm font-medium text-ink">{connection.google_email ?? "Your Google account"}</p>
            <p className="mt-1 text-xs">
              {connection.last_error ? (
                <span className="text-warn">✕ {connection.last_error}</span>
              ) : connection.last_event_at ? (
                <span className="text-accent">✓ Last visit added {formatWhen(connection.last_event_at)}</span>
              ) : (
                <span className="text-muted">Connected {formatWhen(connection.created_at)} · waiting for the first booked visit</span>
              )}
            </p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              {connection.last_error ? (
                <a
                  href="/api/integrations/google/connect"
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent"
                >
                  Connect again
                </a>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={disconnect}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-warn hover:text-warn disabled:opacity-50"
              >
                Disconnect
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-surface p-5">
          {configured ? (
            <>
              <p className="text-sm text-foreground">
                Connect your Google account. Each visit a caller books is added to your main calendar, with their name,
                number and what they asked about.
              </p>
              {canManage ? (
                <a
                  href="/api/integrations/google/connect"
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent/90"
                >
                  Connect Google Calendar
                </a>
              ) : (
                <p className="mt-3 text-xs text-muted">Only the business owner can connect a calendar.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">
              Connecting Google Calendar isn&apos;t switched on for this platform yet. Booked visits are on Appointments
              in the meantime.
            </p>
          )}
        </div>
      )}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
