"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  BackIcon,
  ChatIcon,
  ClipboardIcon,
  DocumentIcon,
  GridIcon,
  HistoryIcon,
  MicIcon,
  PhoneIcon,
  SlidersIcon,
  TestsIcon,
  ToolsIcon,
  TrainingIcon,
  WaveIcon,
} from "@/components/agents/icons";
import { ActionsTab } from "@/components/studio/ActionsTab";
import { QualityOverview } from "@/components/studio/CallQuality";
import { ChecksTab } from "@/components/studio/ChecksTab";
import { OutcomesTab } from "@/components/studio/OutcomesTab";
import { PracticeChat } from "@/components/studio/PracticeChat";
import { PromptTab } from "@/components/studio/PromptTab";
import { ReviseWithAi } from "@/components/studio/ReviseWithAi";
import { ScriptTab } from "@/components/studio/ScriptTab";
import { SettingsTab } from "@/components/studio/SettingsTab";
import { TalkPanel } from "@/components/studio/TalkPanel";
import { TestCallPanel } from "@/components/studio/TestCallPanel";
import { TrainingTab } from "@/components/studio/TrainingTab";
import { VersionsTab } from "@/components/studio/VersionsTab";
import { VoiceTab, useVoiceLibrary } from "@/components/studio/VoiceTab";
import { STUDIO_LANGUAGES, openingSummary, type AgentConfig } from "@/lib/studio/agent-config";
import { checkState, type AgentCheck } from "@/lib/studio/check-list";
import { COMPILE_LIMITS, DEFAULT_SAMPLE_LEAD, compileAgent, type CompileIssue, type SampleLead } from "@/lib/studio/compile";
import { actionsSummary, DROPPED_TRANSFER, goLiveChecklist, readyForCalls, type GoLiveItem } from "@/lib/studio/go-live";
import type { StudioAgentView } from "@/lib/studio/load";
import type { Pronunciation } from "@/lib/studio/pronunciation-rules";
import { maskedPhone } from "@/lib/studio/transfer-rules";
import { TELUGU_VOICES } from "@/lib/studio/voices";

// The keys are the ?tab= addresses, kept as they were when the sections were renamed.
const STUDIO_TABS = [
  { key: "overview", label: "At a glance", group: "Set up", Icon: GridIcon, hint: "How the agent is doing, and what it needs before it takes calls." },
  { key: "script", label: "Conversation", group: "Set up", Icon: ChatIcon, hint: "What the agent says first, how it behaves, and the call flow it follows." },
  { key: "voice", label: "Voice", group: "Set up", Icon: WaveIcon, hint: "How the agent sounds on a call." },
  { key: "settings", label: "Call rules", group: "Set up", Icon: SlidersIcon, hint: "Who the agent is, the languages it speaks, and its call settings." },
  { key: "training", label: "Agent Memory", group: "Teach", Icon: TrainingIcon, hint: "Facts, prices, rules and documents the agent answers from." },
  { key: "actions", label: "Skills", group: "Teach", Icon: ToolsIcon, hint: "What the agent can do besides talk: hang up, transfer, leave a voicemail, send a message." },
  { key: "outcomes", label: "Call results", group: "Teach", Icon: ClipboardIcon, hint: "What to note from every call, how calls are scored, and where the results go." },
  { key: "checks", label: "Test cases", group: "Test and launch", Icon: TestsIcon, hint: "Callers you want to be sure the agent handles, tried before it goes live." },
  { key: "versions", label: "History", group: "Test and launch", Icon: HistoryIcon, hint: "The versions that went live, to look back on or bring one back." },
  { key: "prompt", label: "Full prompt", group: "Test and launch", Icon: DocumentIcon, hint: "Exactly what the agent is told on a call, built from the other sections. You can edit it yourself." },
] as const;
type StudioTab = (typeof STUDIO_TABS)[number]["key"];
const RAIL_GROUPS = ["Set up", "Teach", "Test and launch"] as const;

const BUTTON_BASE = "inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50";
const BUTTON = `${BUTTON_BASE} border-border bg-surface text-foreground hover:border-accent`;
// A tester button while its panel is open.
const BUTTON_ON = `${BUTTON_BASE} border-accent bg-accent-soft text-accent`;

type Notice = { kind: "ok" | "error"; text: string };

const STATUS: Record<StudioAgentView["status"], { label: string; tone: string }> = {
  live: { label: "Live", tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" },
  paused: { label: "Paused", tone: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300" },
  draft: { label: "Draft", tone: "bg-background text-muted" },
  testing: { label: "Testing", tone: "bg-background text-muted" },
};

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** The tab that shows a warning next to its field; null for warnings about the whole agent. */
function tabFor(issue: CompileIssue): StudioTab | null {
  const field = issue.field ?? "";
  if (field.startsWith("script.")) return "script";
  if (field === "actions" || field.startsWith("actions.")) return "actions";
  if (field === "identity" || field.startsWith("behaviour.")) return "settings";
  if (field === "training") return "training";
  if (field.startsWith("voice.")) return "voice";
  if (field === "prompt") return "prompt";
  return null;
}

function Issues({ errors, warnings }: { errors: CompileIssue[]; warnings: CompileIssue[] }) {
  if (!errors.length && !warnings.length) return null;
  return (
    <div className="space-y-2">
      {errors.map((e, i) => (
        <p key={`e${i}`} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {e.message}
        </p>
      ))}
      {warnings.map((w, i) => (
        <p key={`w${i}`} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          {w.message}
        </p>
      ))}
    </div>
  );
}

/** "script", "script and voice", "script, voice and language". */
function listed(words: string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const MARK: Record<GoLiveItem["state"], { sign: string; tone: string }> = {
  done: { sign: "✓", tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" },
  todo: { sign: "!", tone: "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300" },
  note: { sign: "i", tone: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300" },
};

function GoLive({ items }: { items: GoLiveItem[] }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <h2 className="text-sm font-semibold text-ink">{readyForCalls(items) ? "Ready for calls" : "Before it takes calls"}</h2>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-3 text-sm">
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${MARK[item.state].tone}`}>
              {MARK[item.state].sign}
            </span>
            <span>
              <span className="font-semibold text-ink">{item.label}</span>
              <span className="sr-only">{item.state === "done" ? " (done)" : item.state === "todo" ? " (to do)" : " (note)"}</span>
              <span className="text-muted"> · {item.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How much of the prompt's room the agent uses, at the foot of the section rail. */
function PromptMeter({ chars }: { chars: number }) {
  const share = chars / COMPILE_LIMITS.instructions;
  return (
    <div className="space-y-1.5 rounded-xl bg-surface px-3 py-2.5 text-xs text-muted">
      <div className="flex justify-between gap-2">
        <span>Prompt size</span>
        <span className="tabular-nums">
          {chars.toLocaleString("en-IN")} / {COMPILE_LIMITS.instructions.toLocaleString("en-IN")}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full ${share > 1 ? "bg-danger" : share > 0.9 ? "bg-warn" : "bg-accent"}`}
          style={{ width: `${Math.min(100, Math.max(2, share * 100))}%` }}
        />
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-ink">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

function sameWords(a: Pronunciation[], b: Pronunciation[]): boolean {
  return a.length === b.length && a.every((item, i) => item.word === b[i].word && item.sayAs === b[i].sayAs);
}

/**
 * Edits a Studio agent's draft and puts it live (a publish). The prompt and its warnings are compiled
 * in the browser as you type, with the same compiler a publish uses; the server compiles again on publish.
 * Switching sections keeps unsaved edits: the section only changes the address, never the page.
 *
 * On a laptop or wider it fills the window like an app: the sections in a rail on the left, the open
 * one scrolling in the middle, and the chat or phone tester docked on the right when the screen has room.
 */
export function StudioAgentEditor({ initial, initialTab }: { initial: StudioAgentView; initialTab?: string }) {
  const [view, setView] = useState(initial);
  const [config, setConfig] = useState<AgentConfig>(initial.draft);
  // Documents had a section of their own before they joined Agent Memory; old links still land there.
  const [tab, setTab] = useState<StudioTab>(STUDIO_TABS.find((t) => t.key === (initialTab === "documents" ? "training" : initialTab))?.key ?? "overview");
  // Call results (the Outcomes tab) holds its own unsaved edits, so once opened it stays mounted and is only hidden.
  const [outcomesOpened, setOutcomesOpened] = useState(() => tab === "outcomes");
  // Agent Memory holds facts and rules drafted but not yet saved, so it stays mounted the same way.
  const [trainingOpened, setTrainingOpened] = useState(() => tab === "training");
  const [busy, setBusy] = useState<"save" | "publish" | "status" | "undo" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [panel, setPanel] = useState<"chat" | "call" | "talk" | null>(null);
  // A caller's words to try again in the chat; a new one starts the chat again.
  const [retest, setRetest] = useState<{ line: string; n: number } | null>(null);
  const [lead, setLead] = useState<SampleLead>(DEFAULT_SAMPLE_LEAD);
  const [checks, setChecks] = useState<AgentCheck[] | null>(null);
  const [versionsKey, setVersionsKey] = useState(0);
  const content = useRef<HTMLDivElement>(null);

  const dirty = JSON.stringify(config) !== JSON.stringify(view.draft);
  const compiled = useMemo(
    () =>
      compileAgent({
        config,
        business: view.business,
        training: view.training,
        verifiedNumbers: view.verifiedNumbers,
        transfersLive: view.transfersLive,
        pronunciations: view.pronunciations,
      }),
    [config, view.business, view.training, view.verifiedNumbers, view.transfersLive, view.pronunciations]
  );
  const published = view.publishedRevision > 0;
  const savedAsPublished = !dirty && view.revision === view.publishedRevision;
  // A checked transfer number or a word's pronunciation changes what the agent runs without changing
  // the draft. Ones that couldn't be read say nothing either way.
  const outsideChange =
    savedAsPublished && !view.numbersUnread && !view.pronunciationsUnread && view.publishedHash !== null && compiled.hash !== view.publishedHash;
  const upToDate = published && savedAsPublished && !outsideChange;
  // Edits callers don't hear yet: unsaved, or saved and not published.
  const pending = published && !view.liveFromBefore && !upToDate;
  const liveName = view.liveVersion ? `version ${view.liveVersion}` : "the published version";
  const general = compiled.warnings.filter((w) => !tabFor(w));
  const failedChecks = (checks ?? []).filter((c) => checkState(c, compiled.hash) === "failed").length;
  const passedChecks = (checks ?? []).filter((c) => checkState(c, compiled.hash) === "passed").length;
  const count = (t: StudioTab) => (t === "checks" ? failedChecks : compiled.warnings.filter((w) => tabFor(w) === t).length);

  const library = useVoiceLibrary(view.employeeId, config.languages.main);
  const voiceName =
    library.voices?.find((v) => v.id === config.voice.voiceId)?.name ??
    library.cloned.find((v) => v.id === config.voice.voiceId)?.name ??
    TELUGU_VOICES.find((v) => v.id === config.voice.voiceId)?.name ??
    "Another voice";
  const languageName = (code: string) => STUDIO_LANGUAGES.find((l) => l.code === code)?.label ?? code;

  useEffect(() => {
    fetch(`/api/studio/agents/${initial.employeeId}/checks`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setChecks(Array.isArray(data?.checks) ? data.checks : []))
      .catch(() => setChecks([]));
  }, [initial.employeeId]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function open(next: StudioTab) {
    setTab(next);
    if (next === "outcomes") setOutcomesOpened(true);
    if (next === "training") setTrainingOpened(true);
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
    // The section scrolls on its own on wide screens; a newly opened one starts at its top.
    content.current?.scrollTo({ top: 0 });
  }

  async function save(): Promise<boolean> {
    setBusy("save");
    setNotice(null);
    try {
      const res = await fetch(`/api/studio/agents/${view.employeeId}/draft`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes: config, revision: view.revision }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setNotice({ kind: "error", text: data?.error ?? "Could not save." });
        return false;
      }
      setView(data);
      setConfig(data.draft);
      return true;
    } catch {
      setNotice({ kind: "error", text: "Could not reach the server. Your changes are still here; try again." });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (
      view.liveFromBefore &&
      !window.confirm("This agent is taking calls with the script it had before the Studio. Going live replaces it with this version from the next call. Go live now?")
    ) {
      return;
    }
    if (failedChecks && !window.confirm(`${failedChecks} test case${failedChecks === 1 ? "" : "s"} failed on this version. Go live anyway?`)) return;
    const unchecked = view.numbersUnread ? [] : compiled.warnings.filter((w) => w.code === "transfer_number_unchecked");
    if (unchecked.length && !window.confirm(`${unchecked.map((w) => w.message).join(" ")} Go live anyway?`)) return;
    // An agent from before the Studio may transfer calls today; publishing leaves out the transfers it can't use as written.
    const dropped = view.liveFromBefore ? compiled.warnings.filter((w) => DROPPED_TRANSFER.has(w.code)) : [];
    if (dropped.length && !window.confirm(`${dropped.map((w) => w.message).join(" ")} Go live anyway?`)) return;
    // An agent brought in from before the Studio may transfer calls today; publishing stops that for now.
    if (
      view.liveFromBefore &&
      compiled.warnings.some((w) => w.code === "transfers_not_live") &&
      !window.confirm("This agent transfers calls today. Call transfer isn't on in the Studio yet, so going live stops those transfers until it is. Go live anyway?")
    ) {
      return;
    }
    if (dirty && !(await save())) return;
    setBusy("publish");
    setNotice(null);
    try {
      const res = await fetch(`/api/studio/agents/${view.employeeId}/publish`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detail = (data?.errors as CompileIssue[] | undefined)?.map((e) => e.message).join(" ");
        setNotice({ kind: "error", text: [data?.error ?? "Could not go live.", detail].filter(Boolean).join(" ") });
        return;
      }
      if (data.view) {
        setView(data.view);
        setConfig(data.view.draft);
      }
      setVersionsKey((k) => k + 1);
      setNotice({
        kind: "ok",
        text: data.unchanged ? "Nothing has changed since it last went live." : `Live${data.version ? ` as version ${data.version}` : ""}. The next call uses it.`,
      });
    } catch {
      setNotice({ kind: "error", text: "Could not reach the server. Try going live again." });
    } finally {
      setBusy(null);
    }
  }

  /** Puts the draft back to what callers hear: unsaved edits are dropped here, saved ones on the server. */
  async function undo() {
    if (!window.confirm(`Put the draft back to ${liveName}, the one callers hear? Changes that aren't live are lost.`)) return;
    setNotice(null);
    if (view.revision === view.publishedRevision) {
      setConfig(view.draft);
      setNotice({ kind: "ok", text: "Back to the version callers hear." });
      return;
    }
    setBusy("undo");
    try {
      const res = await fetch(`/api/studio/agents/${view.employeeId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: view.revision }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.view) {
        setNotice({ kind: "error", text: data?.error ?? "Could not undo the changes." });
        return;
      }
      restored(data.view, typeof data.shared === "number" ? data.shared : 0);
    } catch {
      setNotice({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }

  // `shared`: items shared with the business's other agents that the restore changed for them too.
  function restored(next: StudioAgentView, shared: number) {
    setView(next);
    setConfig(next.draft);
    setVersionsKey((k) => k + 1);
    const others = shared ? ` It also changed ${shared} item${shared === 1 ? "" : "s"} your other agents share; take them live to put that on their calls.` : "";
    setNotice({
      kind: "ok",
      text: `${next.revision === next.publishedRevision ? "Back to the version callers hear." : "That version is in the draft now. Go live to put it on calls."}${others}`,
    });
  }

  /** Training is saved as it changes; the script edits on this page stay as they are, saved or not. */
  function trained(next: StudioAgentView | null) {
    if (next) setView(next);
    else setNotice({ kind: "error", text: "Saved, but the page couldn't refresh. Reload to see the agent as it is now." });
  }

  async function setPaused(paused: boolean) {
    setBusy("status");
    setNotice(null);
    try {
      const res = await fetch(`/api/studio/agents/${view.employeeId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setNotice({ kind: "error", text: data?.error ?? "Could not change the agent's status." });
        return;
      }
      // Only the status changes here; unsaved edits stay as they are.
      setView((v) => ({ ...v, status: data.status }));
      setNotice({ kind: "ok", text: paused ? "Paused. The agent places no calls until you resume it." : "Resumed. The agent takes calls again." });
    } catch {
      setNotice({ kind: "error", text: "Could not reach the server. Try again." });
    } finally {
      setBusy(null);
    }
  }

  const publishState = view.liveFromBefore
    ? "Taking calls with its earlier script"
    : !published
      ? "Not live yet"
      : upToDate
        ? `${view.liveVersion ? `Version ${view.liveVersion} live` : "Live"}${view.publishedAt ? ` since ${when(view.publishedAt)}` : ""}`
        : "Changes not live yet";
  // From the draft on screen, as the rest of the Overview is.
  const goLive = goLiveChecklist({ ...view, draft: config });
  const status = STATUS[view.status];
  const section = STUDIO_TABS.find((t) => t.key === tab) ?? STUDIO_TABS[0];

  return (
    <div className="flex flex-col overflow-clip rounded-2xl border border-border bg-surface max-lg:min-h-[calc(100svh-2rem)] lg:h-[calc(100svh-6.25rem)] lg:min-h-[34rem]">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <Link href="/dashboard/studio/agents" aria-label="Back to Studio agents" className="rounded-full p-1.5 text-muted hover:bg-background hover:text-ink">
          <BackIcon />
        </Link>
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-base font-semibold text-accent">
          {(view.employeeName.trim()[0] ?? "A").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-semibold text-ink">{view.employeeName}</h1>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
          </div>
          <p className="truncate text-xs text-muted">
            {view.business.name} · {publishState}
            {dirty ? " · not saved" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setPanel(panel === "chat" ? null : "chat")} aria-pressed={panel === "chat"} className={panel === "chat" ? BUTTON_ON : BUTTON}>
            <ChatIcon />
            Chat with it
          </button>
          <button type="button" onClick={() => setPanel(panel === "call" ? null : "call")} aria-pressed={panel === "call"} className={panel === "call" ? BUTTON_ON : BUTTON}>
            <PhoneIcon />
            Call my phone
          </button>
          <button type="button" onClick={() => setPanel(panel === "talk" ? null : "talk")} aria-pressed={panel === "talk"} className={panel === "talk" ? BUTTON_ON : BUTTON}>
            <MicIcon />
            Talk in browser
          </button>
          {view.status === "paused" || view.status === "live" ? (
            <button type="button" onClick={() => setPaused(view.status !== "paused")} disabled={busy !== null} className={BUTTON}>
              {busy === "status" ? "…" : view.status === "paused" ? "Resume" : "Pause"}
            </button>
          ) : null}
          <button type="button" onClick={save} disabled={!dirty || busy !== null} className={BUTTON}>
            {busy === "save" ? "Saving…" : dirty ? "Save" : "Saved"}
          </button>
          <button
            type="button"
            onClick={publish}
            disabled={busy !== null || compiled.errors.length > 0 || (upToDate && !view.drift)}
            title={compiled.errors.length ? "Fix the problems shown first" : undefined}
            className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-surface shadow-xs transition hover:opacity-90 disabled:opacity-50"
          >
            {busy === "publish" ? "Going live…" : upToDate && !view.drift ? "Live" : "Go live"}
          </button>
        </div>
      </header>

      {notice ? (
        <p
          role="status"
          className={`border-b px-4 py-2 text-sm sm:px-6 ${
            notice.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      {pending ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          <span>
            {outsideChange
              ? "Something your agents share changed, such as a checked transfer number or how a word is said, so the agent on calls is out of date. Apply to update it."
              : `These changes aren't on live calls yet. Callers hear ${liveName} until you apply them.`}
          </span>
          <span className="flex gap-2">
            {outsideChange ? null : (
              <button
                type="button"
                onClick={undo}
                disabled={busy !== null}
                className="rounded-full border border-amber-300 px-3 py-1 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:hover:bg-amber-900/40"
              >
                {busy === "undo" ? "Undoing…" : "Undo changes"}
              </button>
            )}
            <button
              type="button"
              onClick={publish}
              disabled={busy !== null || compiled.errors.length > 0}
              title={compiled.errors.length ? "Fix the problems shown first" : undefined}
              className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-surface hover:opacity-90 disabled:opacity-50"
            >
              {busy === "publish" ? "Applying…" : "Apply"}
            </button>
          </span>
        </div>
      ) : null}

      {view.drift ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 sm:px-6 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <span>
            The agent on calls doesn&apos;t match {liveName}: its {listed(view.drift.what)} {view.drift.what.length === 1 ? "was" : "were"} changed outside the
            platform (noticed {when(view.drift.foundAt)}). Callers hear the changed one until you go live again.
          </span>
          {!pending ? (
            <button
              type="button"
              onClick={publish}
              disabled={busy !== null || compiled.errors.length > 0}
              className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-surface hover:opacity-90 disabled:opacity-50"
            >
              {busy === "publish" ? "Going live…" : `Put ${liveName} back`}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav
          aria-label="Agent sections"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-background px-2 py-2 lg:w-56 lg:flex-col lg:gap-4 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-3"
        >
          {RAIL_GROUPS.map((group) => (
            <div key={group} className="contents lg:block">
              <p className="hidden px-3 pb-1.5 text-xs font-medium text-muted lg:block">{group}</p>
              <div className="contents lg:flex lg:flex-col lg:gap-0.5">
                {STUDIO_TABS.filter((t) => t.group === group).map(({ key, label, Icon }) => {
                  const n = count(key);
                  const active = tab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => open(key)}
                      aria-current={active ? "page" : undefined}
                      className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition lg:text-[15px] ${
                        active ? "bg-surface font-semibold text-ink shadow-xs" : "text-foreground hover:bg-surface/60"
                      }`}
                    >
                      <span className={active ? "text-accent" : "text-muted"}>
                        <Icon />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
                      {n ? (
                        <span
                          className={`rounded-full px-1.5 text-xs font-semibold ${
                            key === "checks" ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300" : "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                          }`}
                          title={key === "checks" ? `${n} failed` : `${n} warning${n === 1 ? "" : "s"}`}
                        >
                          {n}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <span className="shrink-0 self-center whitespace-nowrap px-2 text-xs text-muted lg:hidden">
            Prompt {compiled.config.instructions.length.toLocaleString("en-IN")} / {COMPILE_LIMITS.instructions.toLocaleString("en-IN")}
          </span>
          <div className="hidden lg:mt-auto lg:block">
            <PromptMeter chars={compiled.config.instructions.length} />
          </div>
        </nav>

        {/* Relative so screen-reader-only text in here stays in this scroller instead of stretching the page. */}
        <div ref={content} className="relative min-w-0 flex-1 lg:overflow-y-auto">
          <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-8">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">{section.label}</h2>
              <p className="mt-1 text-sm text-muted">{section.hint}</p>
            </div>
            <Issues errors={compiled.errors} warnings={general} />

            {tab === "overview" ? (
              <div className="space-y-6">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Stat
                    label="Status"
                    value={status.label}
                    hint={
                      view.status === "paused"
                        ? "Places no calls until resumed."
                        : view.liveFromBefore
                          ? "Takes calls with its earlier script."
                          : published
                            ? "Takes calls with the live version."
                            : "Go live to put it on calls."
                    }
                  />
                  <Stat
                    label="Live version"
                    value={
                      view.liveFromBefore
                        ? "Earlier script"
                        : !published
                          ? "Not yet"
                          : `${view.liveVersion ? `Version ${view.liveVersion}` : "Live"}${upToDate ? "" : ", changes waiting"}`
                    }
                    hint={
                      view.liveFromBefore
                        ? "Calls use the script it had before the Studio until this one goes live."
                        : view.publishedAt
                          ? `Last ${when(view.publishedAt)}`
                          : undefined
                    }
                  />
                  <Stat label="Calls in the last 7 days" value={view.callsLastWeek.toLocaleString("en-IN")} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="text-foreground">
                    {!checks?.length
                      ? "No test cases yet. Write what a caller might do, and see whether the agent handles it before it goes live."
                      : `Test cases: ${passedChecks} of ${checks.length} passing on this version${failedChecks ? `, ${failedChecks} failed` : ""}.`}
                  </span>
                  <button type="button" onClick={() => open("checks")} className="text-xs font-semibold text-ink underline-offset-2 hover:underline">
                    Open Test cases
                  </button>
                </div>

                <QualityOverview employeeId={view.employeeId} onOpen={() => open("outcomes")} />

                <GoLive items={goLive} />

                <dl className="grid gap-4 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <dt className="text-muted">Opening line</dt>
                    <dd className="mt-1 text-ink">{openingSummary(config.script)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Call flow</dt>
                    <dd className="mt-1">
                      {config.script.flow ? (
                        <p className="line-clamp-6 whitespace-pre-line text-ink">{config.script.flow}</p>
                      ) : (
                        <span className="text-ink">Not written yet</span>
                      )}
                    </dd>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <dt className="text-muted">Skills</dt>
                      <dd className="mt-1 text-ink">{actionsSummary({ draft: config, verifiedNumbers: view.verifiedNumbers, transfersLive: view.transfersLive })}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Voice</dt>
                      <dd className="mt-1 text-ink">{voiceName}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Language</dt>
                      <dd className="mt-1 text-ink">
                        {languageName(config.languages.main)}
                        {config.languages.extra.length ? `, switches to ${config.languages.extra.map(languageName).join(" or ")}` : ""}
                      </dd>
                    </div>
                  </div>
                </dl>

                {compiled.warnings.length ? (
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-ink">Worth a look</h2>
                    <ul className="space-y-1 text-sm">
                      {compiled.warnings.map((w, i) => {
                        const where = tabFor(w);
                        return (
                          <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-background px-3 py-2">
                            <span className="text-foreground">{w.message}</span>
                            {where ? (
                              <button type="button" onClick={() => open(where)} className="text-xs font-semibold text-ink underline-offset-2 hover:underline">
                                Open {STUDIO_TABS.find((t) => t.key === where)?.label}
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === "script" ? (
              <>
                <ReviseWithAi employeeId={view.employeeId} config={config} onAccept={(script) => setConfig({ ...config, script })} />
                <ScriptTab employeeId={view.employeeId} config={config} issues={compiled.warnings} onChange={(script) => setConfig({ ...config, script })} />
              </>
            ) : null}
            {trainingOpened ? (
              <div hidden={tab !== "training"}>
                <TrainingTab
                  employeeId={view.employeeId}
                  language={config.languages.main}
                  issues={compiled.warnings.filter((w) => tabFor(w) === "training")}
                  reloadKey={versionsKey}
                  onSaved={trained}
                  onRetest={(line) => {
                    setRetest((r) => ({ line, n: (r?.n ?? 0) + 1 }));
                    setPanel("chat");
                  }}
                  employeeName={config.identity.name || view.employeeName}
                />
              </div>
            ) : null}
            {tab === "actions" ? (
              <ActionsTab
                employeeId={view.employeeId}
                config={config}
                issues={compiled.warnings}
                transfersLive={view.transfersLive}
                integrations={view.integrations}
                onChange={setConfig}
                onNumbers={(verifiedNumbers) =>
                  setView((v) =>
                    verifiedNumbers === null
                      ? v.numbersUnread
                        ? v
                        : { ...v, numbersUnread: true }
                      : !v.numbersUnread && sameList(v.verifiedNumbers, verifiedNumbers)
                        ? v
                        : { ...v, verifiedNumbers, numbersUnread: false }
                  )
                }
              />
            ) : null}
            {outcomesOpened ? (
              <div hidden={tab !== "outcomes"}>
                <OutcomesTab employeeId={view.employeeId} agentName={config.identity.name || view.employeeName} />
              </div>
            ) : null}
            {tab === "settings" ? <SettingsTab config={config} issues={compiled.warnings} onChange={setConfig} /> : null}
            {tab === "voice" ? (
              <VoiceTab
                employeeId={view.employeeId}
                config={config}
                onChange={(voice) => setConfig({ ...config, voice })}
                onPronunciations={(pronunciations) =>
                  setView((v) =>
                    pronunciations === null
                      ? v.pronunciationsUnread
                        ? v
                        : { ...v, pronunciationsUnread: true }
                      : !v.pronunciationsUnread && sameWords(v.pronunciations, pronunciations)
                        ? v
                        : { ...v, pronunciations, pronunciationsUnread: false }
                  )
                }
              />
            ) : null}
            {tab === "checks" ? (
              <ChecksTab employeeId={view.employeeId} agentName={config.identity.name || view.employeeName} config={config} hash={compiled.hash} checks={checks} onChange={setChecks} />
            ) : null}
            {tab === "versions" ? (
              <VersionsTab
                employeeId={view.employeeId}
                revision={view.revision}
                hasChanges={!upToDate}
                publishedBefore={published && !view.liveVersion}
                reloadKey={versionsKey}
                onRestored={restored}
              />
            ) : null}
            {tab === "prompt" ? (
              <div className="space-y-4">
                <dl className="grid gap-2 rounded-xl border border-border bg-background p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Opening line</dt>
                    <dd className="text-ink">{compiled.config.initial_message ?? "None: waits for the caller"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Language and voice</dt>
                    <dd className="text-ink">
                      {languageName(compiled.config.language.primary)}
                      {/* The config's extras: the compiled Cartesia copy keeps a Telugu agent to Telugu, but our engine switches. */}
                      {config.languages.extra.length ? ` (switches to ${config.languages.extra.map(languageName).join(", ")})` : ""} ·{" "}
                      {voiceName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Silence</dt>
                    <dd className="text-ink">
                      {compiled.config.turn.inactivity_check_in_secs ? `Checks in after ${compiled.config.turn.inactivity_check_in_secs} s, ` : "No check-in, "}
                      ends after {compiled.config.turn.inactivity_end_call_secs} s
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Hang up</dt>
                    <dd className="text-ink">{compiled.config.system_tools.end_call ? "The agent can end the call" : "Only the caller ends the call"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Transfers</dt>
                    <dd className="text-ink">
                      {compiled.config.system_tools.transfer_to_number?.transfers.map((t) => maskedPhone(t.destination.phone_number)).join(", ") || "None"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Voicemail</dt>
                    <dd className="text-ink">
                      {compiled.config.system_tools.voicemail_detection
                        ? compiled.config.system_tools.voicemail_detection.message
                          ? `Leaves: "${compiled.config.system_tools.voicemail_detection.message}"`
                          : "Hangs up without a message"
                        : "Not detected"}
                    </dd>
                  </div>
                </dl>
                <PromptTab
                  prompt={config.prompt}
                  compiled={compiled}
                  issues={compiled.warnings.filter((w) => tabFor(w) === "prompt")}
                  onChange={(prompt) => setConfig({ ...config, prompt })}
                />
              </div>
            ) : null}
          </div>
        </div>

        {panel === "chat" ? (
          <PracticeChat
            key={retest?.n ?? 0}
            draft={retest?.line}
            employeeId={view.employeeId}
            agentName={config.identity.name || view.employeeName}
            config={config}
            opening={compiled.config.initial_message}
            business={view.business}
            lead={lead}
            onLead={setLead}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {panel === "call" ? (
          <TestCallPanel
            employeeId={view.employeeId}
            agentName={config.identity.name || view.employeeName}
            config={config}
            canTransfer={compiled.config.system_tools.transfer_to_number !== null}
            lead={lead}
            onLead={setLead}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {panel === "talk" ? (
          <TalkPanel
            employeeId={view.employeeId}
            agentName={config.identity.name || view.employeeName}
            config={config}
            canTransfer={compiled.config.system_tools.transfer_to_number !== null}
            lead={lead}
            onLead={setLead}
            onClose={() => setPanel(null)}
          />
        ) : null}
      </div>
    </div>
  );
}
