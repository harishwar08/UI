"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Section, SmallButton, input } from "@/components/studio/fields";
import { problemOf, voiceSample, type SamplePlayer } from "@/components/studio/useSamplePlayer";
import type { AgentConfig, StudioLanguage } from "@/lib/studio/agent-config";
import { PRONUNCIATION_LIMITS, type Pronunciation } from "@/lib/studio/pronunciation-rules";

type Item = Pronunciation & { id: string };

const UNREAD = "Couldn't read your words just now.";

async function call(url: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: { error: "Could not reach the server. Try again." } };
  }
}

/**
 * How the business's agents say words the voice gets wrong, such as its own name or an area.
 * They belong to the business, so this list is the same on every agent; the editor hears of each
 * change, since it changes what the agent compiles to.
 */
export function PronunciationsSection({
  employeeId,
  voice,
  language,
  listensFor,
  player,
  onWords,
}: {
  employeeId: string;
  voice: AgentConfig["voice"];
  language: StudioLanguage;
  // English and Hindi calls also listen for the words.
  listensFor: boolean;
  player: SamplePlayer;
  onWords: (words: Pronunciation[] | null) => void;
}) {
  const url = `/api/studio/agents/${employeeId}/pronunciations`;
  const [items, setItems] = useState<Item[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState({ word: "", sayAs: "" });
  const [editing, setEditing] = useState<Item | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  // The list the server sends back; a failed read is never taken for an empty one.
  function took(data: Record<string, unknown> | null, done = "") {
    if (data?.ready === true && Array.isArray(data.pronunciations)) {
      const list = data.pronunciations as Item[];
      setItems(list);
      setLoadError("");
      onWords(list.map(({ word, sayAs }) => ({ word, sayAs })));
      return;
    }
    setItems(null);
    setLoadError(`${done} ${UNREAD}`.trim());
    onWords(null);
  }

  // Words changed on another agent's page change what this one runs, so the editor hears of them here too.
  const loaded = useEffectEvent((data: Record<string, unknown> | null) => took(data));
  useEffect(() => {
    call(url, "GET").then(({ ok, data }) => {
      if (ok) loaded(data);
      else setLoadError(String(data?.error ?? UNREAD));
    });
  }, [url, reload]);

  async function act(key: string, method: "POST" | "PUT" | "DELETE", body: unknown, done: string): Promise<boolean> {
    setBusy(key);
    setError("");
    const { ok, data } = await call(url, method, body);
    setBusy(null);
    if (!ok) {
      setError(String(data?.error ?? "That didn't work. Try again."));
      return false;
    }
    took(data, done);
    return true;
  }

  function listen(key: string, sayAs: string) {
    if (!sayAs.trim()) return;
    player.play(key, voiceSample({ agent: employeeId, voiceId: voice.voiceId, language, speed: voice.speed, volume: voice.volume, text: sayAs }));
  }

  const listenLabel = (key: string) => (player.fetching === key ? "Loading…" : player.playing === key ? "Stop" : "Listen");
  const full = (items?.length ?? 0) >= PRONUNCIATION_LIMITS.perBusiness;
  // Listen keys here all start "say:", so a failed sample shows by these words.
  const heard = problemOf(player, (key) => key.startsWith("say:"));

  return (
    <Section
      title="How words are said"
      hint={`For names the voice says wrong, like your business or an area. Write the word as the agent writes it, usually in English letters, and how it should sound. All your agents share this list; each says a change once it next goes live.${listensFor ? " Calls also listen for these words, so callers who say them are understood." : ""}`}
    >
      {loadError ? (
        <p className="text-sm text-muted">
          {loadError}{" "}
          <button type="button" className="font-semibold text-ink underline" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </p>
      ) : null}
      {!items && !loadError ? <p className="text-sm text-muted">Loading…</p> : null}
      {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      {heard ? <p className="text-sm text-red-700 dark:text-red-300">{heard}</p> : null}

      {items?.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {items.map((item) =>
            editing?.id === item.id ? (
              <li key={item.id} className="flex flex-wrap items-center gap-2 p-3">
                <input aria-label="Word" value={editing.word} maxLength={PRONUNCIATION_LIMITS.word} onChange={(e) => setEditing({ ...editing, word: e.target.value })} className={`${input} min-w-0 flex-1`} />
                <input aria-label="Say it as" value={editing.sayAs} maxLength={PRONUNCIATION_LIMITS.sayAs} onChange={(e) => setEditing({ ...editing, sayAs: e.target.value })} className={`${input} min-w-0 flex-1`} />
                <SmallButton onClick={() => listen(`say:edit:${item.id}`, editing.sayAs)} disabled={!editing.sayAs.trim()} label={`Listen to ${editing.sayAs}`}>
                  {listenLabel(`say:edit:${item.id}`)}
                </SmallButton>
                <SmallButton
                  onClick={async () => {
                    if (await act(item.id, "PUT", { id: item.id, word: editing.word, sayAs: editing.sayAs }, "Saved.")) setEditing(null);
                  }}
                  disabled={busy !== null}
                >
                  {busy === item.id ? "Saving…" : "Save"}
                </SmallButton>
                <SmallButton onClick={() => setEditing(null)} disabled={busy !== null}>
                  Cancel
                </SmallButton>
              </li>
            ) : (
              <li key={item.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">{item.word}</span>
                  <span className="text-muted"> is said </span>
                  <span className="text-ink">&ldquo;{item.sayAs}&rdquo;</span>
                </span>
                <SmallButton onClick={() => listen(`say:word:${item.id}`, item.sayAs)} label={`Listen to ${item.word}`}>
                  {listenLabel(`say:word:${item.id}`)}
                </SmallButton>
                <SmallButton onClick={() => setEditing(item)} disabled={busy !== null}>
                  Change
                </SmallButton>
                <SmallButton onClick={() => act(item.id, "DELETE", { id: item.id }, "Removed.")} disabled={busy !== null} label={`Remove ${item.word}`}>
                  {busy === item.id ? "Removing…" : "Remove"}
                </SmallButton>
              </li>
            )
          )}
        </ul>
      ) : null}

      {items && !full ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act("add", "POST", draft, "Added.")) setDraft({ word: "", sayAs: "" });
          }}
        >
          <input
            aria-label="Word"
            value={draft.word}
            maxLength={PRONUNCIATION_LIMITS.word}
            placeholder="Word, like Kondapur"
            onChange={(e) => setDraft({ ...draft, word: e.target.value })}
            className={`${input} min-w-0 flex-1`}
          />
          <input
            aria-label="Say it as"
            value={draft.sayAs}
            maxLength={PRONUNCIATION_LIMITS.sayAs}
            placeholder="Say it as, like Kon-daa-poor"
            onChange={(e) => setDraft({ ...draft, sayAs: e.target.value })}
            className={`${input} min-w-0 flex-1`}
          />
          <SmallButton onClick={() => listen("say:new", draft.sayAs)} disabled={!draft.sayAs.trim()} label="Listen to how it will sound">
            {listenLabel("say:new")}
          </SmallButton>
          <button
            type="submit"
            disabled={busy !== null || !draft.word.trim() || !draft.sayAs.trim()}
            className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-foreground transition hover:border-accent disabled:opacity-40"
          >
            {busy === "add" ? "Adding…" : "Add"}
          </button>
        </form>
      ) : null}
      {full ? <p className="text-sm text-muted">That&apos;s the most words a business can set. Remove one to add another.</p> : null}
    </Section>
  );
}
