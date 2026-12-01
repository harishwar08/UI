"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { WhatsAppSettings } from "@/lib/whatsapp/settings";

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

const button =
  "rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent disabled:opacity-50";

/** Asks Meta again where the templates stand, submitting any that are missing. */
export function TemplateCheckButton({ businessId }: { businessId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setError(null);
    try {
      await send("/api/whatsapp/templates", "POST", { businessId });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={check} disabled={busy} className={button}>
        {busy ? "Checking…" : "Check again"}
      </button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}

/** Follow-ups on or off, and how many files one sends. */
export function WhatsAppSettingsForm({
  businessId,
  settings,
  canManage,
  oneMessage = false,
}: {
  businessId: string;
  settings: WhatsAppSettings;
  canManage: boolean;
  /** An AiSensy number sends its campaign, one message: there is no count of files. */
  oneMessage?: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [maxFiles, setMaxFiles] = useState(settings.maxFiles);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  async function save(next: { enabled: boolean; maxFiles: number }) {
    setEnabled(next.enabled);
    setMaxFiles(next.maxFiles);
    setBusy(true);
    setMessage(null);
    try {
      await send("/api/whatsapp/settings", "PATCH", { businessId, ...next });
      setMessage({ tone: "good", text: "Saved." });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "bad", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!canManage || busy}
          onChange={(e) => save({ enabled: e.target.checked, maxFiles })}
        />
        {oneMessage ? "Send my AiSensy campaign on WhatsApp" : "Send details on WhatsApp when a caller asks"}
      </label>
      {oneMessage ? null : (
        <label className="flex items-center gap-2 text-sm text-muted">
          Up to
          <select
            value={maxFiles}
            disabled={!canManage || busy}
            onChange={(e) => save({ enabled, maxFiles: Number(e.target.value) })}
            className="rounded-lg border border-border bg-background px-2 py-1 text-sm text-ink"
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          files per caller
        </label>
      )}
      {message ? <span className={`text-xs ${message.tone === "good" ? "text-accent" : "text-danger"}`}>{message.text}</span> : null}
    </div>
  );
}
