"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { HangUpIcon, MicIcon, MicOffIcon, PhoneIcon } from "@/components/agents/icons";
import { TALK_RATE, TalkAudio } from "@/components/studio/talk-audio";
import { EngineTalk, type EngineTalkEnd } from "@/components/studio/talk-engine";
import { Conversation, SampleLeadFields, TestPanel, type Line } from "@/components/studio/TestPanel";
import { VoiceOrb } from "@/components/voice/VoiceOrb";
import type { AgentConfig } from "@/lib/studio/agent-config";
import type { SampleLead } from "@/lib/studio/compile";

// The test copy is told to wrap up within 5 minutes, as on a test call; this ends a talk that runs on.
const MAX_SECONDS = 6 * 60;

type Phase = "idle" | "starting" | "connecting" | "live" | "ended";
// A line of the transcript, keyed by who spoke and Cartesia's turn number (or the engine's segment).
type Turn = { key: string; line: Line };
// Cartesia's socket with our own audio, or a room on our engine (agents switched to it).
type Session = { ws: WebSocket | null; audio: TalkAudio | null; engine: EngineTalk | null; timer: ReturnType<typeof setInterval> | null; done: boolean };
type Ending = { reason: string | null; finishSpeaking?: boolean };

const pill = "inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition";

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * How loud a piece of the agent's voice is, about 0 to 1, from every eighth sample, and how long it
 * plays, for the orb. The socket sends the voice at speaking pace, so a piece plays about as it arrives.
 */
function pcmLevel(base64: string): { level: number; ms: number } {
  const binary = atob(base64);
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 1 < binary.length; i += 16) {
    let sample = binary.charCodeAt(i) | (binary.charCodeAt(i + 1) << 8);
    if (sample >= 0x8000) sample -= 0x10000;
    sum += (sample / 32768) ** 2;
    count++;
  }
  return { level: count ? Math.min(1, Math.sqrt(sum / count) * 5) : 0, ms: (binary.length / 2 / TALK_RATE) * 1000 };
}

// What to tell the owner when the microphone couldn't open (the browser's error names).
function micProblem(err: unknown): string {
  switch ((err as { name?: string } | null)?.name) {
    case "NotFoundError":
    case "OverconstrainedError":
      return "No microphone found. Plug one in and try again.";
    case "NotReadableError":
      return "Your microphone is busy, maybe in a call or another app. Close that and try again.";
    case "NotSupportedError":
      return "This browser can't talk to the agent. Use the latest Chrome, Edge or Safari.";
    default:
      return "Allow the microphone to talk to your agent. It's in the address bar's site settings.";
  }
}

// What Cartesia's fatal errors mean for the owner.
function errorText(code: unknown, message: unknown): string {
  if (code === "missing_dynamic_variables") return "The agent's opening line uses a detail the talk couldn't fill. Try again.";
  return `The talk stopped: ${typeof message === "string" && message ? message : "the voice service had a problem"}. Try again.`;
}

/**
 * Talk in the browser: the owner talks to a test copy of the agent with the unsaved edits, through
 * the microphone, and hears it as a caller would. Real callers keep the published version. The
 * conversation is written out as it goes, and the owner can talk over the agent as on a call.
 * It looks like Priya's widget on the landing page: the orb swelling with whoever talks, the status
 * under it, and the conversation in her bubbles.
 */
export function TalkPanel({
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
  const [phase, setPhase] = useState<Phase>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [endedAs, setEndedAs] = useState<string | null>(null);
  // How often the agent stopped mid-sentence: without headphones it can hear itself and stop.
  const [cutOff, setCutOff] = useState(0);
  const session = useRef<Session | null>(null);
  const secondsRef = useRef(0);
  const orbRef = useRef<HTMLDivElement>(null);
  // How loud the agent's latest piece of voice is, and until when it plays.
  const voice = useRef({ level: 0, until: 0 });
  const listRef = useRef<HTMLDivElement>(null);

  const finish = useCallback(({ reason, finishSpeaking }: Ending) => {
    const current = session.current;
    if (!current || current.done) return;
    current.done = true;
    if (current.timer) clearInterval(current.timer);
    if (current.ws && current.ws.readyState <= WebSocket.OPEN) current.ws.close(1000, "session completed");
    current.audio?.close(finishSpeaking);
    current.engine?.close();
    setSpeaking(false);
    setMuted(false);
    setPhase("ended");
    setEndedAs(reason ?? `Talk ended · ${clock(secondsRef.current)}`);
  }, []);

  // Closing the panel or leaving the page ends the talk.
  useEffect(() => () => finish({ reason: null }), [finish]);

  // The orb swells with whoever is talking, as Priya's does.
  useEffect(() => {
    let frame = 0;
    let level = 0;
    const tick = () => {
      const current = session.current;
      const agent = current?.engine ? current.engine.agentLevel() : performance.now() < voice.current.until ? voice.current.level : 0;
      const mic = current?.engine ? current.engine.micLevel() : (current?.audio?.micLevel() ?? 0);
      const target = !current || current.done ? 0 : Math.max(agent, mic);
      level += (target - level) * 0.25;
      orbRef.current?.style.setProperty("--level", level.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // The newest line stays in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns]);

  // Turns keep the order they started in, so the transcript reads in order even as both sides talk.
  function upsertTurn(key: string, next: (line: Line | undefined) => Line) {
    setTurns((all) => {
      const at = all.findIndex((t) => t.key === key);
      if (at === -1) return [...all, { key, line: next(undefined) }];
      const copy = all.slice();
      copy[at] = { key, line: next(all[at]!.line) };
      return copy;
    });
  }

  // The talk's clock, from when the agent is reachable; it ends a talk that runs past MAX_SECONDS.
  function startClock(current: Session) {
    // Counted from the clock, not the ticks: a background tab runs timers late.
    const startedAt = Date.now();
    current.timer = setInterval(() => {
      secondsRef.current = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(secondsRef.current);
      if (secondsRef.current >= MAX_SECONDS) finish({ reason: `Ended at ${clock(MAX_SECONDS)}, the longest a test talk runs.` });
    }, 500);
  }

  function onEvent(msg: Record<string, unknown>) {
    const current = session.current;
    if (!current || current.done) return;
    const role = msg.role === "assistant" ? "agent" : "caller";
    const key = typeof msg.turn === "number" ? `${role}:${msg.turn}` : null;
    switch (msg.type) {
      case "session_ready":
        setPhase("live");
        current.audio?.streamTo((audio) => {
          if (current.ws?.readyState === WebSocket.OPEN) current.ws.send(JSON.stringify({ type: "audio_input", audio }));
        });
        startClock(current);
        return;
      case "audio_output":
        if (typeof msg.audio === "string") {
          current.audio?.play(msg.audio);
          const piece = pcmLevel(msg.audio);
          voice.current = { level: piece.level, until: performance.now() + piece.ms };
        }
        return;
      case "audio_output_clear":
        current.audio?.stopPlayback();
        voice.current = { level: 0, until: 0 };
        return;
      case "turn_started":
        if (role === "agent") setSpeaking(true);
        if (key) upsertTurn(key, (line) => line ?? { role, text: "" });
        return;
      case "turn_output_text_delta":
        if (key && typeof msg.text === "string") {
          const text = msg.text;
          upsertTurn(key, (line) => ({ role: "agent", text: (line?.text ?? "") + text }));
        }
        return;
      case "turn_ended": {
        if (role === "agent") setSpeaking(false);
        if (role === "agent" && msg.interrupted) setCutOff((n) => n + 1);
        const text = typeof msg.text === "string" ? msg.text.trim() : "";
        if (key && text) upsertTurn(key, () => ({ role, text: role === "agent" && msg.interrupted ? `${text} —` : text }));
        return;
      }
      case "error":
        if (msg.fatal) {
          setError(errorText(msg.code, msg.message));
        } else {
          console.warn("[Talk]", msg.code, msg.message);
        }
        return;
    }
  }

  async function start() {
    setError("");
    setEndedAs(null);
    setTurns([]);
    setSeconds(0);
    setCutOff(0);
    secondsRef.current = 0;
    let audio: TalkAudio;
    try {
      // Made inside the click, so the browser lets it play the agent's voice.
      audio = new TalkAudio();
    } catch {
      return setError(micProblem({ name: "NotSupportedError" }));
    }
    const current: Session = { ws: null, audio, engine: null, timer: null, done: false };
    session.current = current;
    setPhase("starting");

    try {
      await audio.openMicrophone();
    } catch (err) {
      if (current.done) return;
      current.done = true;
      audio.close();
      setPhase("idle");
      return setError(micProblem(err));
    }
    // The panel was closed while the browser asked for the microphone: don't use up a test call.
    if (current.done) return;

    let url: string | null = null;
    let engine: { url: string; token: string } | null = null;
    try {
      const res = await fetch(`/api/studio/agents/${employeeId}/talk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, lead }),
      });
      const data = (await res.json().catch(() => null)) as {
        url?: unknown;
        engine?: { url?: unknown; token?: unknown };
        error?: unknown;
        errors?: { message?: string }[];
      } | null;
      if (res.ok && typeof data?.engine?.url === "string" && typeof data.engine.token === "string") engine = { url: data.engine.url, token: data.engine.token };
      else if (res.ok && typeof data?.url === "string") url = data.url;
      else if (res.status === 401) setError("You've been signed out. Sign in again to talk to your agent.");
      else setError(data?.errors?.[0]?.message ?? String(data?.error ?? "Couldn't start the talk. Try again."));
    } catch {
      setError("Could not reach the server. Try again.");
    }
    if ((!url && !engine) || current.done) {
      if (current.done) return;
      current.done = true;
      audio.close();
      setPhase("idle");
      return;
    }
    if (engine) return talkOnEngine(current, engine);
    if (!url) return;

    setPhase("connecting");
    const ws = new WebSocket(url);
    current.ws = ws;
    let ready = false;
    let failed = false;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "session_create", audio: { input_format: "pcm_24000", output_delivery: "speaking_pace", continuous_input: true } }));
    };
    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === "session_ready") ready = true;
      if (msg.type === "error" && msg.fatal) failed = true;
      onEvent(msg);
    };
    ws.onclose = (event) => {
      if (current.done) return;
      if (!ready) {
        setError((shown) => shown || "Couldn't connect to the agent. Try again.");
        return finish({ reason: "The talk didn't start." });
      }
      const at = clock(secondsRef.current);
      if (failed) return finish({ reason: `The talk stopped · ${at}` });
      // Cartesia closes normally when the agent hangs up, just after its goodbye, so that plays out.
      if (event.code === 1000) return finish({ reason: `${agentName} ended the talk · ${at}`, finishSpeaking: true });
      setError("The connection to the agent dropped. Check your internet and try again.");
      finish({ reason: `The connection dropped · ${at}` });
    };
  }

  // An agent on our own engine: the browser joins the room its worker waits in.
  async function talkOnEngine(current: Session, room: { url: string; token: string }) {
    // LiveKit opens its own microphone; this one only checked that the browser allows it.
    current.audio?.close();
    current.audio = null;
    setPhase("connecting");
    const ended: Record<EngineTalkEnd, () => void> = {
      agent: () => finish({ reason: `${agentName} ended the talk · ${clock(secondsRef.current)}` }),
      dropped: () => {
        setError("The connection to the agent dropped. Check your internet and try again.");
        finish({ reason: `The connection dropped · ${clock(secondsRef.current)}` });
      },
      no_agent: () => {
        setError("The agent didn't come on. Try again in a moment.");
        finish({ reason: "The talk didn't start." });
      },
    };
    // The engine sends each stretch of speech as its own piece ("Hello." "This is Ravi."); one
    // speaker's pieces in a row read as one line, as Cartesia's turns do.
    const pieces: { key: string; role: Line["role"]; text: string }[] = [];
    const talk = new EngineTalk({
      onLine: (key, role, text) => {
        const piece = pieces.find((p) => p.key === key);
        if (piece) piece.text = text;
        else pieces.push({ key, role, text });
        const merged: Turn[] = [];
        for (const p of pieces) {
          const last = merged.at(-1);
          if (last && last.line.role === p.role) last.line = { role: p.role, text: `${last.line.text} ${p.text}`.trim() };
          else merged.push({ key: p.key, line: { role: p.role, text: p.text } });
        }
        setTurns(merged);
      },
      onSpeaking: setSpeaking,
      onEnded: (why) => ended[why](),
    });
    current.engine = talk;
    try {
      await talk.connect(room.url, room.token);
    } catch (err) {
      if (current.done) return;
      console.warn("[Talk] couldn't join the engine's room", err);
      setError("Couldn't connect to the agent. Try again.");
      return finish({ reason: "The talk didn't start." });
    }
    if (current.done) return;
    setPhase("live");
    startClock(current);
  }

  function toggleMute() {
    session.current?.audio?.mute(!muted);
    session.current?.engine?.mute(!muted);
    setMuted(!muted);
  }

  const lines = turns.map((t) => t.line).filter((line) => line.text);
  const busy = phase === "starting" || phase === "connecting";
  const live = phase === "live";
  const status =
    phase === "starting"
      ? "Getting your agent ready…"
      : phase === "connecting"
        ? "Connecting…"
        : live
          ? `${muted ? "Muted" : speaking ? `${agentName} is talking. Talk over it to interrupt.` : "Listening. Go ahead and talk."} · ${clock(seconds)}`
          : phase === "ended"
            ? endedAs
            : `Talk to ${agentName} as a caller would.`;

  return (
    <TestPanel title="Talk in browser" hint="Talk to your agent with your unsaved changes through your microphone. Real callers keep the live version." onClose={onClose}>
      {phase === "idle" || phase === "ended" ? <SampleLeadFields lead={lead} onChange={onLead} /> : null}
      <div className="flex flex-col items-center px-4 pb-4 pt-6 text-center">
        <div aria-hidden>
          <VoiceOrb orbRef={orbRef} live={live} thinking={busy} />
        </div>
        <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted" role="status">
          {live ? <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${muted ? "bg-muted" : speaking ? "bg-accent" : "animate-pulse bg-emerald-500"}`} /> : null}
          {status}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {live ? (
            <>
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={muted}
                className={`${pill} ${muted ? "bg-accent-soft text-accent" : "bg-background text-foreground hover:bg-accent-soft"}`}
              >
                {muted ? <MicOffIcon /> : <MicIcon />}
                {muted ? "Unmute" : "Mute"}
              </button>
              <button
                type="button"
                onClick={() => finish({ reason: null })}
                className={`${pill} bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70`}
              >
                <HangUpIcon />
                End talk
              </button>
            </>
          ) : (
            <button type="button" onClick={start} disabled={busy} className={`${pill} bg-accent px-5 text-surface shadow-xs hover:opacity-90 disabled:opacity-60`}>
              <PhoneIcon />
              {busy ? "Starting…" : phase === "ended" ? "Talk again" : "Start talking"}
            </button>
          )}
        </div>
        {!live ? (
          <div className="mt-3 max-w-xs space-y-1 text-xs text-muted">
            <p>Free, and the agent wraps up within 5 minutes. Headphones help it hear only you.</p>
            {canTransfer ? <p>Talks don&apos;t transfer: where a real call would ring your team, the agent only says it&apos;s connecting you.</p> : null}
          </div>
        ) : null}
        {cutOff >= 2 ? (
          <p className="mt-3 max-w-xs text-xs text-muted">
            {agentName} stopped mid-sentence {cutOff} times. If you didn&apos;t talk over it, it&apos;s hearing itself through your speakers: use headphones, or
            press Mute while it talks.
          </p>
        ) : null}
      </div>
      <div ref={listRef} className="min-h-[120px] flex-1 overflow-y-auto border-t border-border px-4 py-4">
        {lines.length ? (
          <Conversation lines={lines} agentName={agentName} />
        ) : (
          <p className="pt-4 text-center text-xs text-muted">What you and {agentName} say shows here as you talk.</p>
        )}
      </div>
      {error ? <p className="border-t border-border px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</p> : null}
    </TestPanel>
  );
}
