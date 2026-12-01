"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const OPTIONS = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "closed", label: "Closed" },
] as const;

/** Marks a setup request new, contacted or closed. */
export function RequestStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    const before = value;
    setValue(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/requests/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't save. Try again.");
      router.refresh();
    } catch (err) {
      setValue(before);
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-1">
      <label className="sr-only" htmlFor={`request-${id}`}>
        Request status
      </label>
      <select
        id={`request-${id}`}
        value={value}
        disabled={saving}
        onChange={(e) => change(e.target.value)}
        className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-100 outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-700 disabled:opacity-60"
      >
        {OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </div>
  );
}
