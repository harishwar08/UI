"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { TranscriptViewSwitch, useTranscriptView } from "@/components/owner/TranscriptTurns";
import { Conversation, SampleLeadFields, TestPanel } from "@/components/studio/TestPanel";
import { input } from "@/components/studio/fields";
import { BLOCK_SECONDS, VOICE_TIERS, rateLabel } from "@/lib/billing/plans";
import type { CallTranscriptTurn } from "@/lib/database.types";
import type { AgentConfig } from "@/lib/studio/agent-config";
import type { SampleLead } from "@/lib/studio/compile";
import type { TranscriptLine } from "@/lib/studio/practice";
import type { TestCallState } from "@/lib/studio/test-call";
import { TELUGU_VOICES, voiceTier } from "@/lib/studio/voices";
import { lineAsTurn, transcriptLanguage, type TranscriptView } from "@/lib/voice/transcript-views";

type Versions = Pick<CallTranscriptTurn, TranscriptView>;

// A line's versions are kept by what was said, so a line that changes is written out again.
const lineKey = (line: TranscriptLine) => `${line.role}:${line.text}`;

const primary = "rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-50";

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: { error: "Could not reach the server. Try again." } };
  }
}

/**
 * Test call: rings the number typed here from a test copy of the agent with the unsaved edits, so
 * the owner hears it as a caller would while real callers keep the published version: any number,
 * with no code to check it, as often as they like. The transcript appears as the call goes, readable
 * like a call's in the call's language, in English letters or in English.
 */
export function TestCallPanel({
  employeeId,
  agentName,
  config,
  canTransfer,
  lead,
  onLead,
  onClose,
}: {
  employeeId: string;
  agentName: string;
  config: AgentConfig;
  // Whether the draft compiles with a transfer, so a real call could ring the team.
  canTransfer: boolean;
  lead: SampleLead;
  onLead: (lead: SampleLead) => void;
  onClose: () => void;
}) {
  // The number to ring, null until the last one rung has loaded.
  const [number, setNumber] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsCredits, setNeedsCredits] = useState(false);
  const [callId, setCallId] = useState<string | null>(null);
  const [call, setCall] = useState<TestCallState | null>(null);
  const [versions, setVersions] = useState<Record<string, Versions>>({});
  const asked = useRef(new Set<string>());
  const view = useTranscriptView();
  const transcript = call?.transcript;
  const language = transcript ? transcriptLanguage(transcript.map(lineAsTurn)) : null;

  // Offers the number the last test call rang, as an owner types it: without +91.
  useEffect(() => {
    fetch("/api/studio/test-phone")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { lastNumber?: string | null } | null) => setNumber(data?.lastNumber?.replace(/^\+91/, "") ?? ""))
      .catch(() => setNumber(""));
  }, []);

  // Follows the latest call every 3 seconds until it ends.
  useEffect(() => {
    if (!callId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/studio/agents/${employeeId}/test-call?call=${encodeURIComponent(callId)}`, { cache: "no-store" });
        const data = res.ok ? ((await res.json()) as TestCallState) : null;
        if (stopped) return;
        if (data) setCall(data);
        if (data?.state === "ended") return;
      } catch {
        // Try again on the next tick.
      }
      if (!stopped) timer = setTimeout(tick, 3000);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [callId, employeeId]);

  // Each new line is written out once in the three views, a few seconds after it shows. Nothing is
  // asked before the call's language shows, or for a call held in English.
  useEffect(() => {
    if (!callId || !transcript || !language) return;
    const wanted = transcript.flatMap((line, i) => (asked.current.has(lineKey(line)) ? [] : [i]));
    if (!wanted.length) return;
    wanted.forEach((i) => asked.current.add(lineKey(transcript[i]!)));
    void post(`/api/studio/agents/${employeeId}/test-call/transcript`, { call: callId, lines: wanted }).then(({ ok, data }) => {
      const lines = ok && Array.isArray(data?.lines) ? (data.lines as (TranscriptLine & Versions)[]) : [];
      if (!lines.length) return;
      setVersions((current) => {
        const next = { ...current };
        for (const { role, text, ...made } of lines) next[lineKey({ role, text })] = made;
        return next;
      });
    });
  }, [callId, employeeId, language, transcript]);

  async function ring() {
    setBusy(true);
    setError("");
    setNeedsCredits(false);
    setCall(null);
    const { ok, data } = await post(`/api/studio/agents/${employeeId}/test-call`, { config, lead, phone: number ?? "" });
    setBusy(false);
    if (!ok || typeof data?.callId !== "string") {
      setNeedsCredits(data?.needsCredits === true);
      const first = Array.isArray(data?.errors) ? (data.errors[0] as { message?: string } | undefined)?.message : undefined;
      return setError(first ?? String(data?.error ?? "Couldn't place the test call. Try again."));
    }
    setCall({ state: "ringing", seconds: null, transcript: [], endReason: null });
    setCallId(data.callId);
  }

  // A test call is charged at the rate of the draft voice it rings with.
  const tier = VOICE_TIERS[voiceTier(config.voice.voiceId)];
  const voiceName = TELUGU_VOICES.find((v) => v.id === config.voice.voiceId)?.name;
  const status = !call
    ? null
    : call.state === "ringing"
      ? "Ringing…"
      : call.state === "live"
        ? `On the call${call.seconds !== null ? ` · ${clock(call.seconds)}` : ""}`
        : call.endReason ?? `Call ended${call.seconds !== null ? ` · ${clock(call.seconds)}` : ""}`;

  return (
    <TestPanel title="Call my phone" hint="Rings any number you type, with your unsaved changes. Real callers keep the live version." onClose={onClose}>
      {number !== null ? <SampleLeadFields lead={lead} onChange={onLead} /> : null}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {number === null ? <p className="text-sm text-muted">Loading…</p> : null}

        {number !== null ? (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-sm text-foreground">Number to ring</span>
              <input inputMode="tel" value={number} placeholder="98765 43210" onChange={(e) => setNumber(e.target.value)} className={`${input} w-full`} />
            </label>
            <button type="button" onClick={ring} disabled={busy || !number.trim() || call?.state === "ringing" || call?.state === "live"} className={`${primary} w-full`}>
              {busy ? "Getting your agent ready…" : call && call.state !== "ended" ? "Calling…" : callId ? "Ring again" : "Ring this number"}
            </button>
            <p className="text-xs text-muted">
              Test calls use credits: {rateLabel(tier.ratePaise)} a minute{voiceName ? ` in ${voiceName}'s voice` : ""} ({tier.name}), in{" "}
              {BLOCK_SECONDS}-second blocks, and nothing if you don&apos;t answer. The agent wraps up within 5 minutes. Talking in the browser is free.
            </p>
            {canTransfer ? (
              <p className="text-xs text-muted">
                Test calls don&apos;t transfer: where a real call would ring your team, the agent only says it&apos;s connecting you. Chatting with it shows which number it would ring.
              </p>
            ) : null}
          </div>
        ) : null}

        {status ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">{status}</p>
            {language ? <TranscriptViewSwitch language={language} /> : null}
          </div>
        ) : null}
        {transcript?.length ? (
          <Conversation
            lines={transcript.map((line) => ({ ...line, text: (language && versions[lineKey(line)]?.[view]) || line.text }))}
            agentName={agentName}
          />
        ) : null}
      </div>
      {error ? (
        <p className="border-t border-border px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
          {needsCredits ? (
            <>
              {" "}
              <Link href="/dashboard/usage#buy" className="font-semibold underline">
                Buy credits
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </TestPanel>
  );
}
