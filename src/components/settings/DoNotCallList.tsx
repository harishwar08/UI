"use client";

import { useEffect, useState } from "react";

import { useConfirm } from "@/components/ui/ConfirmDialog";

import { fieldClass, primaryButton, secondaryButton } from "./parts";

type Entry = { phone: string; reason: string | null; created_at: string };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Numbers your AI employee never calls: add one, see the list, take one off. Owners only. */
export function DoNotCallList() {
  const confirm = useConfirm();
  const [numbers, setNumbers] = useState<Entry[] | null>(null);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/do-not-call")
      .then((res) => res.json().then((data) => (res.ok ? data : Promise.reject(new Error(data.error)))))
      .then(
        (data) => !cancelled && setNumbers(data.numbers ?? []),
        (err: Error) => {
          if (cancelled) return;
          setNumbers([]);
          setError(err.message || "Could not load the list.");
        }
      );
    return () => {
      cancelled = true;
    };
  }, []);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy("add");
    setError("");
    try {
      const res = await fetch("/api/do-not-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, reason: reason.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not add the number.");
      const entry = { phone: data.blocked, reason: reason.trim() || null, created_at: new Date().toISOString() };
      setNumbers((list) => [entry, ...(list ?? []).filter((n) => n.phone !== data.blocked)]);
      setPhone("");
      setReason("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(entry: Entry) {
    const confirmed = await confirm({
      title: `Allow calls to ${entry.phone} again?`,
      message: "Your AI employee can call this number again. Campaigns that already skipped it keep skipping it, and cancelled callbacks stay cancelled.",
      confirmLabel: "Allow calls",
    });
    if (!confirmed) return;
    setBusy(entry.phone);
    setError("");
    try {
      const res = await fetch(`/api/do-not-call?phone=${encodeURIComponent(entry.phone)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not remove the number.");
      setNumbers((list) => (list ?? []).filter((n) => n.phone !== entry.phone));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          type="tel"
          required
          placeholder="Phone number"
          aria-label="Phone number to block"
          className={`${fieldClass} sm:w-48`}
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          placeholder="Reason (optional)"
          aria-label="Reason"
          className={fieldClass}
        />
        <button type="submit" disabled={busy === "add"} className={`${primaryButton} shrink-0`}>
          {busy === "add" ? "Adding…" : "Add number"}
        </button>
      </form>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}

      {numbers === null ? (
        <div className="h-12 animate-pulse rounded-lg bg-background" aria-busy="true" />
      ) : numbers.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {numbers.map((entry) => (
            <li key={entry.phone} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div className="min-w-0">
                <p className="font-mono text-sm text-ink">{entry.phone}</p>
                <p className="truncate text-xs text-muted">
                  Added {date(entry.created_at)}
                  {entry.reason ? ` · ${entry.reason}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => remove(entry)} disabled={busy === entry.phone} className={secondaryButton}>
                {busy === entry.phone ? "Removing…" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No numbers yet. Anyone who asks not to be called again goes here.</p>
      )}
    </div>
  );
}
