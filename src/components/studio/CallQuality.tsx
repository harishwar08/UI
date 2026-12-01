"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Section, SmallButton, input } from "@/components/studio/fields";
import type { QualityTrend } from "@/lib/studio/quality";
import { QUALITY_LIMITS, SUGGESTED_CRITERIA } from "@/lib/voice/call-quality";

type Loaded = { criteria: string[] | null; trend: QualityTrend | null };
type Message = { kind: "ok" | "error"; text: string };

function useQuality(employeeId: string, reload: number, onLoaded?: (data: Loaded) => void) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const loadedEvent = useEffectEvent((data: Loaded) => onLoaded?.(data));
  useEffect(() => {
    fetch(`/api/studio/agents/${employeeId}/quality`)
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
      .then(({ ok, data }) => {
        if (!ok || !data || !("criteria" in data)) throw new Error(data?.error ?? "Couldn't load what a good call does.");
        setLoaded(data as Loaded);
        setError("");
        loadedEvent(data as Loaded);
      })
      .catch((err: Error) => setError(err.message || "Couldn't load what a good call does."));
  }, [employeeId, reload]);
  return { loaded, setLoaded, error };
}

const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The Outcomes tab's list of what a good call does. Every call after a save is marked against it
 * and scored; it isn't part of the draft, so it needs no publish.
 */
export function QualityCriteria({ employeeId, agentName }: { employeeId: string; agentName: string }) {
  const [reload, setReload] = useState(0);
  const [list, setList] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [stale, setStale] = useState(false);
  const { loaded, setLoaded, error } = useQuality(employeeId, reload, (data) => {
    setList(data.criteria ?? []);
    setStale(false);
    setMessage(null);
  });

  const saved = loaded?.criteria ?? [];
  const dirty = loaded?.criteria != null && !same(list, saved);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const hint = `After every call, ${agentName} is marked against these and the call gets a score. Changes count from the next call; no need to go live. Up to ${QUALITY_LIMITS.criteria}.`;

  if (!loaded) {
    return (
      <Section title="What a good call does" hint={hint}>
        {error ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
            {error}
            <button type="button" onClick={() => setReload((r) => r + 1)} className="text-xs font-semibold text-muted hover:text-ink">
              Try again
            </button>
          </p>
        ) : (
          <p className="text-sm text-muted">Loading…</p>
        )}
      </Section>
    );
  }

  if (loaded.criteria === null) {
    return (
      <Section title="What a good call does" hint={hint}>
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted">Marking calls isn&apos;t switched on yet.</p>
      </Section>
    );
  }

  const full = list.length >= QUALITY_LIMITS.criteria;
  const listed = new Set(list.map((c) => c.trim().toLowerCase()));
  const suggestions = SUGGESTED_CRITERIA.filter((s) => !listed.has(s.toLowerCase()));

  function change(next: string[]) {
    setList(next);
    setMessage(null);
  }

  async function save() {
    const lines = list.map((c) => c.replace(/\s+/g, " ").trim());
    if (lines.some((c) => !c)) return setMessage({ kind: "error", text: "Fill in every line, or remove the empty ones." });
    const twice = lines.find((c, i) => lines.findIndex((o) => o.toLowerCase() === c.toLowerCase()) !== i);
    if (twice) return setMessage({ kind: "error", text: `"${twice}" is on the list twice.` });
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/quality`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quality: lines, previous: saved }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStale(res.status === 409);
        setMessage({ kind: "error", text: data?.error ?? "Could not save." });
        return;
      }
      setLoaded((l) => (l ? { ...l, criteria: data.criteria } : l));
      setList(data.criteria);
      setMessage({ kind: "ok", text: data.unchanged ? "Nothing changed." : "Saved. Calls from now on are marked against these." });
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Your changes are still here; try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="What a good call does" hint={hint}>
      {list.length ? (
        <ul className="space-y-2">
          {list.map((line, index) => (
            <li key={index} className="flex gap-2">
              <input
                value={line}
                maxLength={QUALITY_LIMITS.text}
                placeholder="e.g. Asked the customer's budget"
                aria-label={`Good call point ${index + 1}`}
                onChange={(e) => change(list.map((c, i) => (i === index ? e.target.value : c)))}
                className={input}
              />
              <SmallButton label={`Remove ${line || "this point"}`} onClick={() => change(list.filter((_, i) => i !== index))}>
                Remove
              </SmallButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted">Nothing yet, so calls aren&apos;t scored. Pick a suggestion below or add your own.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {suggestions.map((s) => (
          <SmallButton key={s} disabled={full} onClick={() => change([...list, s])}>
            + {s}
          </SmallButton>
        ))}
        <SmallButton disabled={full} onClick={() => change([...list, ""])}>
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
          <button type="button" onClick={() => change(saved)} className="text-xs font-semibold text-muted hover:text-ink">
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
  );
}

function percent(score: number | null): string {
  return score === null ? "–" : `${score}%`;
}

/** The Overview's call quality: this week against last, and how often each point was done. */
export function QualityOverview({ employeeId, onOpen }: { employeeId: string; onOpen: () => void }) {
  const { loaded, error } = useQuality(employeeId, 0);

  const openLink = (text: string) => (
    <button type="button" onClick={onOpen} className="text-xs font-semibold text-ink underline-offset-2 hover:underline">
      {text}
    </button>
  );

  if (error) return <p className="text-xs text-muted">Couldn&apos;t load call quality just now.</p>;
  // Nothing to show before the migration, or while loading.
  if (!loaded || loaded.criteria === null) return null;

  if (!loaded.criteria.length) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
        <span className="text-foreground">Calls aren&apos;t scored yet. List what a good call does, and every call after gets a score.</span>
        {openLink("Open Outcomes")}
      </div>
    );
  }

  const trend = loaded.trend;
  if (!trend?.thisWeek.calls) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
        <span className="text-foreground">
          {trend ? "No calls scored in the last 7 days." : "Couldn't read this week's scores just now."} Calls are marked against {loaded.criteria.length} point
          {loaded.criteria.length === 1 ? "" : "s"}.
        </span>
        {openLink("See the points")}
      </div>
    );
  }

  const change = trend.thisWeek.score !== null && trend.lastWeek.score !== null ? trend.thisWeek.score - trend.lastWeek.score : null;
  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">Call quality, last 7 days</h2>
          <p className="text-xs text-muted">
            {trend.thisWeek.calls} call{trend.thisWeek.calls === 1 ? "" : "s"} scored
            {trend.lastWeek.calls ? `; the week before, ${percent(trend.lastWeek.score)} from ${trend.lastWeek.calls}` : ""}
          </p>
        </div>
        <p className="text-lg font-semibold text-ink tabular-nums">
          {percent(trend.thisWeek.score)}
          {change ? (
            <span className={`ml-2 text-xs font-semibold ${change > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
              {change > 0 ? "▲" : "▼"} {Math.abs(change)}
            </span>
          ) : null}
        </p>
      </div>
      {trend.marks.length ? (
        <ul className="space-y-2 text-sm">
          {trend.marks.map((mark) => {
            const share = Math.round((100 * mark.met) / mark.of);
            return (
              <li key={mark.text}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-foreground">{mark.text}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {mark.met} of {mark.of}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60" aria-hidden>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="text-right">{openLink("Change what a good call does")}</div>
    </section>
  );
}
