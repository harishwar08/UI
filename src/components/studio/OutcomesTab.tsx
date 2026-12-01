"use client";

import { useEffect, useState } from "react";

import { DeliverySettings } from "@/components/owner/DeliverySettings";
import { QualityCriteria } from "@/components/studio/CallQuality";
import { Section, SmallButton, Toggle, input } from "@/components/studio/fields";
import type { DeliveryTarget } from "@/lib/database.types";
import { KIND_LABELS } from "@/lib/delivery/destinations";
import type { RecentDelivery } from "@/lib/studio/outcomes";
import {
  FIELD_TYPE_LABELS,
  keyFromLabel,
  MAX_CAPTURE_FIELDS,
  MAX_CHOICE,
  MAX_CHOICES,
  SUGGESTED_FIELDS,
  choiceKey,
  type CaptureField,
  type CaptureFieldType,
} from "@/lib/voice/capture-fields";

type Loaded = { fields: CaptureField[]; applied: boolean; targets: DeliveryTarget[]; deliveries: RecentDelivery[]; emailConfigured: boolean };
type Message = { kind: "ok" | "error"; text: string };

// A choice field ready to use, with ranges the owner can change.
const BUDGET_CHOICES: CaptureField = {
  key: "budget",
  label: "Budget",
  type: "choice",
  choices: ["Under ₹50 lakh", "₹50 lakh – 1 crore", "Over ₹1 crore"],
  hint: "The range they said",
};

const STATUS_TEXT: Record<RecentDelivery["status"], string> = { sent: "Sent", failed: "Failed", pending: "Sending" };

function formatWhen(value: string): string {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}

/** The answers a choice field can have, added one at a time. */
function ChoicesEditor({ choices, onChange }: { choices: string[]; onChange: (choices: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const text = draft.trim();
  const repeated = text !== "" && choices.some((c) => choiceKey(c) === choiceKey(text));
  const full = choices.length >= MAX_CHOICES;

  function add() {
    if (!text || repeated || full) return;
    onChange([...choices, text]);
    setDraft("");
  }

  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-2">
        {choices.map((choice, i) => (
          <li key={`${choice}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-1 pl-3 pr-1 text-xs text-ink">
            {choice}
            <button
              type="button"
              aria-label={`Remove ${choice}`}
              onClick={() => onChange(choices.filter((_, j) => j !== i))}
              className="rounded-full px-1.5 text-muted hover:text-ink"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          value={draft}
          maxLength={MAX_CHOICE}
          disabled={full}
          placeholder={full ? `Up to ${MAX_CHOICES} choices` : "Add a choice, such as ₹50 lakh – 1 crore"}
          aria-label="New choice"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className={input}
        />
        <SmallButton onClick={add} disabled={!text || repeated || full}>
          Add
        </SmallButton>
      </div>
      {repeated ? <p className="text-xs text-amber-900 dark:text-amber-300">That choice is already on the list.</p> : null}
      {choices.length < 2 ? <p className="text-xs text-muted">Add at least 2 choices for the agent to pick between.</p> : null}
    </div>
  );
}

/**
 * What the agent finds out on calls, and where the results go. Neither is part of the draft:
 * the fields reach the next call without a publish, and the destinations are the business's.
 */
export function OutcomesTab({ employeeId, agentName }: { employeeId: string; agentName: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [fields, setFields] = useState<CaptureField[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    fetch(`/api/studio/agents/${employeeId}/outcomes`)
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (!ok || !Array.isArray(data?.fields)) throw new Error(data?.error ?? "Couldn't load this agent's outcomes.");
        setLoaded(data as Loaded);
        setFields(data.fields);
        setLoadError("");
        setStale(false);
        setMessage(null);
      })
      .catch((err: Error) => setLoadError(err.message || "Couldn't load this agent's outcomes."));
  }, [employeeId, reload]);

  // The fields aren't part of the draft, so the editor's own guard doesn't cover them.
  const dirty = loaded !== null && JSON.stringify(fields) !== JSON.stringify(loaded.fields);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!loaded) {
    return loadError ? (
      <p className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
        {loadError}
        <button type="button" onClick={() => setReload((r) => r + 1)} className="text-xs font-semibold text-muted hover:text-ink">
          Try again
        </button>
      </p>
    ) : (
      <p className="text-sm text-muted">Loading…</p>
    );
  }

  const saved = loaded.fields;
  const full = fields.length >= MAX_CAPTURE_FIELDS;
  const usedKeys = new Set(fields.map((f) => f.key));
  const suggestions = [BUDGET_CHOICES, ...SUGGESTED_FIELDS.filter((s) => s.key !== "budget")].filter((s) => !usedKeys.has(s.key));

  function update(index: number, patch: Partial<CaptureField>) {
    setFields((list) =>
      list.map((field, i) => {
        if (i !== index) return field;
        const next: CaptureField = { ...field, ...patch };
        // Unsaved fields take their key from the name; saved ones keep theirs so past answers still line up.
        if (patch.label !== undefined && !saved.some((s) => s.key === field.key)) next.key = keyFromLabel(patch.label) || field.key;
        if (next.type === "choice") next.choices = next.choices ?? [];
        else delete next.choices;
        if (!next.required) delete next.required;
        if (!next.hint) delete next.hint;
        return next;
      })
    );
    setMessage(null);
  }

  function add(field?: CaptureField) {
    if (full) return;
    setFields((list) => [...list, field ?? { key: `field_${list.length + 1}_${Date.now().toString(36).slice(-4)}`, label: "", type: "text" }]);
    setMessage(null);
  }

  async function save() {
    if (fields.some((f) => !f.label.trim())) return setMessage({ kind: "error", text: "Give every field a name, or remove the empty ones." });
    const short = fields.find((f) => f.type === "choice" && (f.choices?.length ?? 0) < 2);
    if (short) return setMessage({ kind: "error", text: `${short.label} needs at least 2 choices.` });
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/outcomes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields, previous: saved }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStale(res.status === 409);
        setMessage({ kind: "error", text: data?.error ?? "Could not save." });
        return;
      }
      setLoaded((l) => (l ? { ...l, fields: data.fields } : l));
      setFields(data.fields);
      setMessage({
        kind: "ok",
        text: data.unchanged
          ? "Nothing changed."
          : data.applied
            ? "Saved. From the next call, the agent asks for these and the results show them."
            : "Saved. The results of the next call show them; the agent itself is briefed by the live site.",
      });
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Your changes are still here; try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <Section
        title={`What ${agentName} finds out`}
        hint={`Asked naturally on every call, one thing at a time. The answers show on each lead and go wherever results go. Changes reach the next call; no need to go live. Up to ${MAX_CAPTURE_FIELDS}.`}
      >
        {fields.length ? (
          <ul className="space-y-3">
            {fields.map((field, index) => (
              // Index, not key: an unsaved field's key follows its name, and a changing key would drop focus.
              <li key={index} className="space-y-3 rounded-xl border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-[1.4fr_0.9fr_auto] sm:items-center">
                  <input
                    value={field.label}
                    maxLength={60}
                    placeholder="e.g. Budget"
                    aria-label="Field name"
                    onChange={(e) => update(index, { label: e.target.value })}
                    className={input}
                  />
                  <select
                    value={field.type}
                    aria-label="Answer type"
                    onChange={(e) => update(index, { type: e.target.value as CaptureFieldType })}
                    className={input}
                  >
                    {(Object.keys(FIELD_TYPE_LABELS) as CaptureFieldType[]).map((type) => (
                      <option key={type} value={type}>
                        {FIELD_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                  <SmallButton label={`Remove ${field.label || "this field"}`} onClick={() => setFields((list) => list.filter((_, i) => i !== index))}>
                    Remove
                  </SmallButton>
                </div>
                <input
                  value={field.hint ?? ""}
                  maxLength={160}
                  placeholder="Note for the agent (optional), such as: the range, not an exact figure"
                  aria-label="Note for the agent"
                  onChange={(e) => update(index, { hint: e.target.value })}
                  className={input}
                />
                {field.type === "choice" ? <ChoicesEditor choices={field.choices ?? []} onChange={(choices) => update(index, { choices })} /> : null}
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted">Make sure the agent asks about this one</p>
                  <Toggle
                    checked={field.required === true}
                    onChange={(on) => update(index, { required: on ? true : undefined })}
                    label={`Make sure the agent asks about ${field.label || "this field"}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted">Nothing yet. Pick a suggestion below or add your own.</p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {suggestions.map((s) => (
            <SmallButton key={s.key} disabled={full} onClick={() => add(s)}>
              + {s.label}
              {s.type === "choice" ? " (choices)" : ""}
            </SmallButton>
          ))}
          <SmallButton disabled={full} onClick={() => add()}>
            + Your own
          </SmallButton>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {dirty && !saving ? (
            <button type="button" onClick={() => setFields(saved)} className="text-xs font-semibold text-muted hover:text-ink">
              Undo changes
            </button>
          ) : null}
          {message ? (
            <p role="status" className={`text-sm ${message.kind === "ok" ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
              {message.text}
            </p>
          ) : null}
          {stale ? (
            <button type="button" onClick={() => setReload((r) => r + 1)} className="text-xs font-semibold text-muted hover:text-ink">
              Reload
            </button>
          ) : null}
        </div>
      </Section>

      <QualityCriteria employeeId={employeeId} agentName={agentName} />

      <Section title="Where results go" hint="After every call, the summary and these answers go to each place that's on. These are your whole business's, the same as in Settings.">
        <DeliverySettings initialTargets={loaded.targets} canManage emailConfigured={loaded.emailConfigured} />
        {loaded.deliveries.length ? (
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-semibold text-muted">Latest {loaded.deliveries.length} sent</summary>
            <ul className="mt-2 space-y-1">
              {loaded.deliveries.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background px-3 py-1.5 text-xs">
                  <span className="min-w-0 text-ink">
                    {d.leadName ?? "A call"} · {d.target ? `${KIND_LABELS[d.target.kind]}, ${d.target.destination}` : "a removed destination"}
                  </span>
                  <span className={d.status === "failed" ? "text-red-700 dark:text-red-300" : "text-muted"}>
                    {STATUS_TEXT[d.status]} {formatWhen(d.created_at)}
                    {d.status === "failed" && d.error ? `: ${d.error}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="text-xs text-muted">Nothing has been sent from a call yet. Use Send test on a destination to try it.</p>
        )}
      </Section>
    </div>
  );
}
