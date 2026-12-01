"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { KnowledgeDocuments } from "@/components/rag/KnowledgeDocuments";
import { CallSuggestions } from "@/components/studio/CallSuggestions";
import { SpeakButton } from "@/components/studio/SpeakButton";
import { FieldIssues, SmallButton, Toggle, input } from "@/components/studio/fields";
import { KindSwitch, Status, type Message } from "@/components/studio/training-controls";
import type { StudioLanguage } from "@/lib/studio/agent-config";
import type { CompileIssue } from "@/lib/studio/compile";
import type { StudioAgentView } from "@/lib/studio/load";
import {
  SOURCE_LABELS,
  TRAINING_LIMITS,
  capsBroken,
  countTraining,
  type TrainingEntry,
  type TrainingKind,
  type TrainingProposal,
  type TrainingSource,
} from "@/lib/studio/training-list";

type Saved = { items?: TrainingEntry[]; view?: StudioAgentView | null };
// A proposal on the review list; `replace` archives the item it contradicts when saved.
type Review = TrainingProposal & { key: number; replace: boolean };

// Big enough to read small print on a price list, small enough to send quickly from a phone.
const PHOTO_EDGE = 1600;

/** The photo as a JPEG data URL no wider or taller than PHOTO_EDGE. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

function Chip({ children, tone = "bg-background text-muted" }: { children: ReactNode; tone?: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{children}</span>;
}

/**
 * Teaching: the owner types, says or photographs what the agent should know, and checks the facts
 * and rules the AI makes of it before saving them. Saving changes the draft; callers hear it after
 * a publish.
 */
function TeachBox({
  employeeId,
  language,
  items,
  seed,
  onSaved,
}: {
  employeeId: string;
  language: StudioLanguage;
  items: TrainingEntry[];
  // Text to start from, such as a question callers asked; the box takes the cursor to its end.
  seed?: string;
  onSaved: (data: Saved) => void;
}) {
  const [text, setText] = useState(seed ?? "");
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = area.current;
    if (!seed || !el) return;
    el.scrollIntoView({ block: "center" });
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [seed]);
  const [spoke, setSpoke] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState<"photo" | "read" | "save" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [review, setReview] = useState<Review[] | null>(null);
  const [source, setSource] = useState<TrainingSource>("typed");
  const [shared, setShared] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const reviewBox = useRef<HTMLDivElement>(null);

  // Drafted items live only on this page until saved, so leaving it asks first.
  useEffect(() => {
    if (!review) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [review]);

  const byId = new Map(items.map((item) => [item.id, item]));
  const active = items.filter((item) => !item.archived);
  const kept = active.filter((item) => !review?.some((r) => r.replace && r.conflictsWith === item.id));
  const adding = (review ?? []).map((r) => ({ kind: r.kind, isCore: r.isCore, content: r.text }));
  const broken = review ? capsBroken(countTraining(active), countTraining([...kept, ...adding])) : [];

  async function pick(chosen: File | undefined) {
    if (!chosen) return;
    setBusy("photo");
    setMessage(null);
    try {
      setPhoto(await shrink(chosen));
    } catch {
      setMessage({ kind: "error", text: "Couldn't open that photo. Try a JPEG or PNG." });
    } finally {
      setBusy(null);
      if (file.current) file.current.value = "";
    }
  }

  async function read() {
    setBusy("read");
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/teach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, image: photo }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.proposals)) {
        setMessage({ kind: "error", text: data?.error ?? "Couldn't read that. Try again." });
        return;
      }
      setReview((data.proposals as TrainingProposal[]).map((p, key) => ({ ...p, key, replace: p.conflictsWith !== null })));
      setSource(photo ? "photo" : spoke ? "voice" : "typed");
      // The list opens below the box, often past the bottom of the screen; testers missed it and its Save.
      requestAnimationFrame(() => reviewBox.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }

  function change(key: number, patch: Partial<Review>) {
    setReview((list) => (list ?? []).map((r) => (r.key === key ? { ...r, ...patch, isCore: (patch.kind ?? r.kind) === "rule" ? false : (patch.isCore ?? r.isCore) } : r)));
  }

  async function save() {
    if (!review?.length) return;
    setBusy("save");
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/training`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source,
          items: review.map((r) => ({ kind: r.kind, category: r.category, text: r.text, isCore: r.isCore, shared, replaces: r.replace ? r.conflictsWith : null })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ kind: "error", text: data?.error ?? "Couldn't save. Try again." });
        return;
      }
      onSaved(data);
      const facts = review.filter((r) => r.kind === "fact").length;
      const rules = review.length - facts;
      const what = [facts ? `${facts} fact${facts === 1 ? "" : "s"}` : "", rules ? `${rules} rule${rules === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
      setMessage({ kind: "ok", text: `Saved ${what}. Try them in a chat, then go live to put them on calls.` });
      setReview(null);
      setText("");
      setPhoto(null);
      setSpoke(false);
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor="teach-text" className="text-sm font-semibold text-ink">
          Teach your agent
        </label>
        <span className="flex items-center gap-2">
          <SpeakButton
            language={language}
            onText={(said) => {
              setSpoke(true);
              setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}${said}`.slice(0, TRAINING_LIMITS.teachText));
            }}
          />
          <SmallButton onClick={() => file.current?.click()} disabled={busy !== null}>
            {busy === "photo" ? "Opening…" : photo ? "Change photo" : "Add a photo"}
          </SmallButton>
          <input ref={file} type="file" accept="image/*" className="hidden" aria-label="Photo to teach from" onChange={(e) => pick(e.target.files?.[0])} />
        </span>
      </div>
      <textarea
        ref={area}
        id="teach-text"
        value={text}
        rows={3}
        maxLength={TRAINING_LIMITS.teachText}
        placeholder="We're closed on Tuesdays. Parking is free for one car. Never quote a price before asking their budget."
        onChange={(e) => setText(e.target.value)}
        className={`${input} resize-y bg-surface`}
      />
      {photo ? (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, not a hosted image */}
          <img src={photo} alt="The photo to teach from" className="h-20 w-20 rounded-lg border border-border object-cover" />
          <SmallButton onClick={() => setPhoto(null)}>Remove photo</SmallButton>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">A price list, menu, brochure or board works. You check everything before it&apos;s saved.</p>
        <SmallButton onClick={read} disabled={busy !== null || (!text.trim() && !photo)}>
          {busy === "read" ? "Reading…" : "Make facts and rules"}
        </SmallButton>
      </div>

      {review ? (
        <div ref={reviewBox} className="scroll-mt-4 space-y-3 border-t border-border pt-3">
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink">
              {review.length} item{review.length === 1 ? "" : "s"} to check, not saved yet.
            </span>{" "}
            Fix anything the AI got wrong, then press Save below. Mark a fact core when the agent must never get it wrong; core facts come
            first.
          </p>
          <ul className="space-y-2">
            {review.map((r) => {
              const same = r.sameAs ? byId.get(r.sameAs) : undefined;
              const conflict = r.conflictsWith ? byId.get(r.conflictsWith) : undefined;
              return (
                <li key={r.key} className="space-y-2 rounded-lg border border-border bg-surface p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <KindSwitch value={r.kind} onChange={(kind) => change(r.key, { kind })} />
                    <input
                      aria-label="Category"
                      value={r.category}
                      maxLength={TRAINING_LIMITS.category}
                      onChange={(e) => change(r.key, { category: e.target.value })}
                      className={`${input} w-32 px-2 py-1 text-xs`}
                    />
                    {r.kind === "fact" ? (
                      <label className="flex items-center gap-1.5 text-xs text-foreground">
                        <input type="checkbox" checked={r.isCore} onChange={(e) => change(r.key, { isCore: e.target.checked })} />
                        Core
                      </label>
                    ) : null}
                    <span className="ml-auto">
                      <SmallButton onClick={() => setReview((list) => (list ?? []).filter((x) => x.key !== r.key))}>Remove</SmallButton>
                    </span>
                  </div>
                  <textarea
                    aria-label="What the agent should know"
                    value={r.text}
                    rows={2}
                    maxLength={TRAINING_LIMITS.content}
                    onChange={(e) => change(r.key, { text: e.target.value })}
                    className={`${input} resize-y`}
                  />
                  {same ? (
                    <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                      The agent already knows this: &ldquo;{same.content}&rdquo;
                    </p>
                  ) : null}
                  {conflict ? (
                    <div className="space-y-1 rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">
                      <p>This says something different from: &ldquo;{conflict.content}&rdquo;</p>
                      <label className="flex items-center gap-1.5 font-semibold">
                        <input type="checkbox" checked={r.replace} onChange={(e) => change(r.key, { replace: e.target.checked })} />
                        Replace the old one
                      </label>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <span>Use for all your agents</span>
              <Toggle checked={shared} onChange={setShared} label="Use for all your agents" />
            </label>
            <span className="flex gap-2">
              <SmallButton onClick={() => setReview(null)} disabled={busy !== null}>
                Discard
              </SmallButton>
              <button
                type="button"
                onClick={save}
                disabled={busy !== null || !review.length || broken.length > 0 || review.some((r) => !r.text.trim())}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-surface shadow-xs transition hover:opacity-90 disabled:opacity-50"
              >
                {busy === "save" ? "Saving…" : `Save ${review.length} item${review.length === 1 ? "" : "s"}`}
              </button>
            </span>
          </div>
          <FieldIssues issues={broken.map((text) => ({ message: text }))} />
        </div>
      ) : null}

      <Status message={message} />
    </div>
  );
}

/** One saved item, with editing in place. */
function ItemRow({ item, busy, onSave }: { item: TrainingEntry; busy: boolean; onSave: (patch: Record<string, unknown>) => Promise<boolean> }) {
  const [editing, setEditing] = useState<TrainingEntry | null>(null);

  if (editing) {
    return (
      <li className="space-y-2 rounded-lg border border-accent bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <KindSwitch value={editing.kind} onChange={(kind) => setEditing({ ...editing, kind, isCore: kind === "rule" ? false : editing.isCore })} />
          <input
            aria-label="Category"
            value={editing.category}
            maxLength={TRAINING_LIMITS.category}
            onChange={(e) => setEditing({ ...editing, category: e.target.value })}
            className={`${input} w-32 px-2 py-1 text-xs`}
          />
          {editing.kind === "fact" ? (
            <label className="flex items-center gap-1.5 text-xs text-foreground">
              <input type="checkbox" checked={editing.isCore} onChange={(e) => setEditing({ ...editing, isCore: e.target.checked })} />
              Core
            </label>
          ) : null}
          <label className="flex items-center gap-1.5 text-xs text-foreground">
            <input type="checkbox" checked={editing.shared} onChange={(e) => setEditing({ ...editing, shared: e.target.checked })} />
            All agents
          </label>
        </div>
        <textarea
          aria-label="What the agent should know"
          value={editing.content}
          rows={2}
          maxLength={TRAINING_LIMITS.content}
          onChange={(e) => setEditing({ ...editing, content: e.target.value })}
          className={`${input} resize-y`}
        />
        <div className="flex justify-end gap-2">
          <SmallButton onClick={() => setEditing(null)} disabled={busy}>
            Cancel
          </SmallButton>
          <SmallButton
            disabled={busy || !editing.content.trim()}
            onClick={async () => {
              const ok = await onSave({
                kind: editing.kind,
                category: editing.category,
                content: editing.content,
                isCore: editing.isCore,
                shared: editing.shared,
              });
              if (ok) setEditing(null);
            }}
          >
            {busy ? "Saving…" : "Save"}
          </SmallButton>
        </div>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className={`text-sm ${item.archived ? "text-muted line-through decoration-muted/60" : "text-ink"}`}>{item.content}</p>
        <p className="flex flex-wrap gap-1.5">
          <Chip>{item.category}</Chip>
          <Chip>{SOURCE_LABELS[item.source]}</Chip>
          {item.isCore ? <Chip tone="bg-accent/15 text-ink">Core</Chip> : null}
          {item.shared ? <Chip tone="bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">All agents</Chip> : null}
        </p>
      </div>
      <span className="flex gap-2">
        {item.archived ? (
          <SmallButton onClick={() => onSave({ archived: false })} disabled={busy}>
            {busy ? "Restoring…" : "Restore"}
          </SmallButton>
        ) : (
          <>
            <SmallButton onClick={() => setEditing(item)} disabled={busy}>
              Edit
            </SmallButton>
            <SmallButton
              onClick={() => {
                if (!item.shared || window.confirm("This is used by all your agents. Archive it for all of them?")) void onSave({ archived: true });
              }}
              disabled={busy}
            >
              {busy ? "Archiving…" : "Archive"}
            </SmallButton>
          </>
        )}
      </span>
    </li>
  );
}

/** Items grouped by category, in the order they were taught. */
function groups(items: TrainingEntry[]): [string, TrainingEntry[]][] {
  const map = new Map<string, TrainingEntry[]>();
  for (const item of items) map.set(item.category, [...(map.get(item.category) ?? []), item]);
  return [...map.entries()];
}

function TrainingList({ employeeId, items, onChanged }: { employeeId: string; items: TrainingEntry[]; onChanged: (data: Saved) => void }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const q = query.trim().toLowerCase();
  const shown = items.filter((item) => !q || item.content.toLowerCase().includes(q) || item.category.includes(q));
  const active = shown.filter((item) => !item.archived);
  const archived = shown.filter((item) => item.archived);
  const counts = countTraining(items.filter((item) => !item.archived));

  async function patch(item: TrainingEntry, body: Record<string, unknown>): Promise<boolean> {
    setBusy(item.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/training/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ kind: "error", text: data?.error ?? "Couldn't save. Try again." });
        return false;
      }
      onChanged(data);
      return true;
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Try again." });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const section = (kind: TrainingKind, title: string, hint: string) => {
    const list = active.filter((item) => item.kind === kind).sort((a, b) => Number(b.isCore) - Number(a.isCore));
    if (!list.length) return null;
    return (
      <section className="space-y-3">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
          <p className="text-sm text-muted">{hint}</p>
        </div>
        {groups(list).map(([category, entries]) => (
          <div key={category} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{category}</p>
            <ul className="space-y-2">
              {entries.map((item) => (
                <ItemRow key={item.id} item={item} busy={busy === item.id} onSave={(body) => patch(item, body)} />
              ))}
            </ul>
          </div>
        ))}
      </section>
    );
  };

  if (!items.length) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted">
        Nothing taught yet. Type a few facts above, say them, or send a photo of a price list.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          aria-label="Search the training"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${input} max-w-xs`}
        />
        <p className="text-xs text-muted">
          {counts.rules} of {TRAINING_LIMITS.rules} rules · {counts.facts} of {TRAINING_LIMITS.facts} facts · core facts{" "}
          {counts.coreFactChars.toLocaleString("en-IN")} / {TRAINING_LIMITS.coreFactChars.toLocaleString("en-IN")} characters
        </p>
      </div>
      <Status message={message} />
      {section("rule", "Rules", "How the agent behaves. It always follows these.")}
      {section("fact", "Facts", "What the agent can tell callers.")}
      {q && !active.length ? <p className="text-sm text-muted">Nothing matches &ldquo;{query}&rdquo;.</p> : null}
      {archived.length ? (
        <section className="space-y-2">
          <button type="button" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived} className="text-sm font-semibold text-muted hover:text-foreground">
            {showArchived ? "Hide" : "Show"} archived ({archived.length})
          </button>
          {showArchived ? (
            <ul className="space-y-2">
              {archived.map((item) => (
                <ItemRow key={item.id} item={item} busy={busy === item.id} onSave={(body) => patch(item, body)} />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/**
 * The Training tab: teaching, and the facts and rules the agent knows. Items shared with all
 * agents show here too. Every change lands in the draft, so callers hear it after a publish.
 */
export function TrainingTab({
  employeeId,
  language,
  issues,
  reloadKey,
  onSaved,
  onRetest,
  employeeName,
}: {
  employeeId: string;
  language: StudioLanguage;
  issues: CompileIssue[];
  reloadKey: number;
  onSaved: (view: StudioAgentView | null) => void;
  // Opens practice chat with a caller's words ready to send; without it, there's no chat to try them in.
  onRetest?: (line: string) => void;
  employeeName: string;
}) {
  const [items, setItems] = useState<TrainingEntry[] | null>(null);
  const [error, setError] = useState("");
  // What a "Teach the answer" put in the teach box; a new one starts the box again with it.
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);

  useEffect(() => {
    let stopped = false;
    fetch(`/api/studio/agents/${employeeId}/training`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (stopped) return;
        if (Array.isArray(data?.items)) setItems(data.items);
        else setError("Couldn't load the training. Reload to try again.");
      })
      .catch(() => !stopped && setError("Couldn't load the training. Reload to try again."));
    return () => {
      stopped = true;
    };
  }, [employeeId, reloadKey]);

  function changed(data: Saved) {
    if (Array.isArray(data.items)) setItems(data.items);
    onSaved(data.view ?? null);
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Facts are what the agent can tell callers, like prices and timings. Rules are how it behaves. Longer material, like brochures and
        price lists, goes in{" "}
        <a href="#documents" className="font-semibold text-ink underline-offset-2 hover:underline">
          Documents
        </a>{" "}
        below. They are this agent&apos;s own, and also show under its name on the Knowledge base page in the main menu.
      </p>
      <CallSuggestions
        employeeId={employeeId}
        reloadKey={reloadKey}
        onSaved={changed}
        onTeach={(text) => setSeed((s) => ({ text, n: (s?.n ?? 0) + 1 }))}
        onRetest={onRetest}
      />
      <TeachBox key={seed?.n ?? 0} seed={seed?.text} employeeId={employeeId} language={language} items={items ?? []} onSaved={changed} />
      <FieldIssues issues={issues} />
      {error ? <p className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      {!items && !error ? <p className="text-sm text-muted">Loading…</p> : null}
      {items ? <TrainingList employeeId={employeeId} items={items} onChanged={changed} /> : null}
      <section id="documents" className="scroll-mt-4 space-y-3 border-t border-border pt-6">
        <div>
          <h2 className="text-base font-semibold text-ink">Documents</h2>
          <p className="mt-1 text-sm text-muted">
            Brochures, price lists and policies for this agent only. A live agent uses a new or changed document from its next call,
            without going live again.
          </p>
        </div>
        <KnowledgeDocuments employeeId={employeeId} employeeName={employeeName} />
      </section>
    </div>
  );
}
