"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { OrbLayers, VoiceOrb } from "@/components/voice/VoiceOrb";
import { GuideAudio } from "@/landing/voice-guide/guide-audio";
import { GUIDE_NAME as NAME, GUIDE_WELCOME as WELCOME } from "@/landing/content";

/**
 * Priya, the voice agent visitors can talk to or type to from the corner of the landing page.
 * Hearing the product answer them is the most convincing demo we have.
 */

const OPEN_EVENT = "voice-guide:open";

const SUGGESTIONS = ["What can your agents do?", "Mee agents Telugu lo matladathaya?", "How do I get started?"];
const HISTORY_SENT = 12;

type Role = "agent" | "visitor";
type Message = { id: number; role: Role; text: string; pending?: boolean };
/** "idle" means no voice call; the rest are the stages of one. */
type Phase = "idle" | "connecting" | "listening" | "hearing" | "thinking" | "speaking";

type TurnEvent =
  | { type: "heard"; text: string }
  | { type: "text"; text: string }
  | { type: "audio"; data: string; rate: number }
  | { type: "error"; during: string; message: string }
  | { type: "done"; reply: string; timings?: Record<string, number> };

const STATUS: Record<Phase, string> = {
  idle: "Speak or type a message",
  connecting: "Connecting…",
  listening: "Listening — go ahead",
  hearing: "Listening…",
  thinking: "Thinking…",
  speaking: "Speaking · tap to interrupt",
};

/** Opens the guide from anywhere on the page and starts a voice call. */
export function TalkToAgentButton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { call: true } }))}>
      {children}
    </button>
  );
}

export function VoiceGuide({ voiceReady }: { voiceReady: boolean }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(
    WELCOME ? [{ id: 0, role: "agent", text: WELCOME }] : []
  );
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [typing, setTyping] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  const phaseRef = useRef<Phase>("idle");
  const audioRef = useRef<GuideAudio | null>(null);
  const turnRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const speechEndedAt = useRef(0);

  const inCall = phase !== "idle";
  const started = messages.some((m) => m.role === "visitor");

  function setPhase(next: Phase) {
    phaseRef.current = next;
    setPhaseState(next);
    // "hearing" is the microphone's own doing, so it keeps the utterance it has started.
    if (next === "listening") audioRef.current?.listen(true);
    else if (next !== "hearing") audioRef.current?.listen(false);
  }

  function updateMessages(change: (current: Message[]) => Message[]) {
    messagesRef.current = change(messagesRef.current);
    setMessages(messagesRef.current);
  }

  function addMessage(role: Role, text: string, pending = false): number {
    const id = nextId.current++;
    updateMessages((current) => [...current, { id, role, text, pending }]);
    return id;
  }

  function editMessage(id: number, change: (m: Message) => Message | null) {
    updateMessages((current) => current.flatMap((m) => (m.id === id ? (change(m) ?? []) : [m])));
  }

  /** One exchange with the server: sends what the visitor said or typed and plays the streamed reply. */
  async function runTurn(turn: { audio?: Blob; message?: string; greet?: boolean }, speak: boolean) {
    turnRef.current?.abort();
    const controller = new AbortController();
    turnRef.current = controller;

    const history = messagesRef.current
      .filter((m) => m.text && !m.pending)
      .slice(-HISTORY_SENT)
      .map((m) => ({ role: m.role, text: m.text }));

    let visitorId: number | null = null;
    if (turn.message) addMessage("visitor", turn.message);
    else if (turn.audio) visitorId = addMessage("visitor", "", true);

    const form = new FormData();
    form.append("history", JSON.stringify(history));
    form.append("speak", speak ? "1" : "0");
    if (turn.greet) form.append("greet", "1");
    if (turn.message) form.append("message", turn.message);
    if (turn.audio) form.append("audio", turn.audio, "speech.wav");

    let agentId: number | null = null;
    let voiced = false;

    const handle = (event: TurnEvent) => {
      if (event.type === "heard") {
        if (visitorId !== null) editMessage(visitorId, (m) => (event.text ? { ...m, text: event.text, pending: false } : null));
        visitorId = null;
      } else if (event.type === "text") {
        if (agentId === null) {
          if (turn.greet && messagesRef.current.length > 0 && messagesRef.current[0].role === "agent") {
            agentId = messagesRef.current[0].id;
            editMessage(agentId, (m) => ({ ...m, text: event.text }));
          } else {
            agentId = addMessage("agent", event.text);
          }
        } else {
          editMessage(agentId, (m) => ({ ...m, text: m.text + event.text }));
        }
      } else if (event.type === "audio") {
        const audio = audioRef.current;
        if (!audio) return;
        if (!voiced) {
          voiced = true;
          audio.startReply();
          setPhase("speaking");
          if (process.env.NODE_ENV === "development" && speechEndedAt.current) {
            console.info(`[guide] voice started ${Math.round(performance.now() - speechEndedAt.current)} ms after the visitor stopped talking`);
          }
        }
        audio.play(event.data, event.rate);
      } else if (event.type === "error") {
        setNotice(event.message);
      } else if (event.type === "done" && process.env.NODE_ENV === "development" && event.timings) {
        console.info("[guide] server timings (ms)", event.timings);
      }
    };

    try {
      const res = await fetch("/api/guide", { method: "POST", body: form, signal: controller.signal });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `${NAME} couldn't answer just now. Please try again.`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffered = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        let end: number;
        while ((end = buffered.indexOf("\n")) >= 0) {
          const line = buffered.slice(0, end).trim();
          buffered = buffered.slice(end + 1);
          if (line) handle(JSON.parse(line) as TurnEvent);
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setNotice((err as Error).message || "Something went wrong. Please try again.");
    } finally {
      if (visitorId !== null) editMessage(visitorId, () => null);
      if (turnRef.current === controller) turnRef.current = null;
    }
    if (controller.signal.aborted) return;

    if (phaseRef.current === "idle") {
      setBusy(false);
    } else if (voiced) {
      // Back to listening once the last of the reply has played (onPlaybackEnd).
      audioRef.current?.endOfReply();
    } else {
      setPhase("listening");
    }
  }

  async function startCall() {
    if (phaseRef.current !== "idle" || !voiceReady) return;
    setNotice(null);
    turnRef.current?.abort();
    setBusy(false);

    // Created inside the click, before anything is awaited, so the browser lets it play.
    const audio = new GuideAudio({
      onSpeechStart: () => {
        if (phaseRef.current === "listening") setPhase("hearing");
      },
      onSpeechDropped: () => {
        if (phaseRef.current === "hearing") setPhase("listening");
      },
      onUtterance: (wav) => {
        speechEndedAt.current = performance.now();
        setPhase("thinking");
        void runTurn({ audio: wav }, true);
      },
      onPlaybackEnd: () => {
        if (phaseRef.current === "speaking") setPhase("listening");
      },
    });
    audioRef.current = audio;
    setPhase("connecting");

    try {
      await audio.openMicrophone();
    } catch (err) {
      audio.close();
      audioRef.current = null;
      setPhase("idle");
      const name = (err as DOMException)?.name;
      setNotice(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow it from the icon in your address bar, or type instead."
          : name === "NotFoundError"
            ? "No microphone found. You can still type to Priya."
            : "Couldn't start the microphone. You can still type to Priya.",
      );
      return;
    }
    if (audioRef.current !== audio) return; // Hung up while the browser was asking.
    speechEndedAt.current = 0;
    void runTurn({ greet: true }, true);
  }

  function endCall() {
    turnRef.current?.abort();
    turnRef.current = null;
    audioRef.current?.close();
    audioRef.current = null;
    setPhase("idle");
  }

  /** Stops Priya mid-reply and listens instead. */
  function interrupt() {
    turnRef.current?.abort();
    turnRef.current = null;
    audioRef.current?.stopPlayback();
    setPhase("listening");
  }

  function send(text: string) {
    const message = text.trim().slice(0, 500);
    if (!message) return;
    setTyping("");
    setNotice(null);
    if (phaseRef.current === "idle") {
      if (busy) return;
      setBusy(true);
      void runTurn({ message }, false);
    } else {
      audioRef.current?.stopPlayback();
      speechEndedAt.current = performance.now();
      setPhase("thinking");
      void runTurn({ message }, true);
    }
  }

  function onOrbClick() {
    if (phase === "idle") void startCall();
    else if (phase === "speaking" || phase === "thinking") interrupt();
  }

  const onOpenRequest = useEffectEvent((call: boolean) => {
    setOpen(true);
    if (call && voiceReady) void startCall();
    else requestAnimationFrame(() => inputRef.current?.focus());
  });

  useEffect(() => {
    const listener = (event: Event) => onOpenRequest(Boolean((event as CustomEvent<{ call?: boolean }>).detail?.call));
    // A link to /#talk (from an ad, say) opens the guide; the call still waits for a tap.
    const fromLink = () => {
      if (window.location.hash === "#talk") onOpenRequest(false);
    };
    window.addEventListener(OPEN_EVENT, listener);
    window.addEventListener("hashchange", fromLink);
    const initial = setTimeout(fromLink);
    return () => {
      window.removeEventListener(OPEN_EVENT, listener);
      window.removeEventListener("hashchange", fromLink);
      clearTimeout(initial);
    };
  }, []);

  // Hang up if the visitor leaves the page mid-call.
  useEffect(
    () => () => {
      turnRef.current?.abort();
      audioRef.current?.close();
    },
    [],
  );

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, open]);

  // The orb swells with whoever is talking.
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    let level = 0;
    const tick = () => {
      const audio = audioRef.current;
      const current = phaseRef.current;
      const target = !audio
        ? 0
        : current === "speaking"
          ? audio.voiceLevel()
          : current === "listening" || current === "hearing"
            ? audio.micLevel()
            : 0;
      level += (target - level) * 0.25;
      orbRef.current?.style.setProperty("--level", level.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const status = !voiceReady && phase === "idle" ? "Type a message" : STATUS[phase];

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end">
      {open ? (
        <section
          role="dialog"
          aria-label={`Talk to ${NAME}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="flex max-h-[min(660px,calc(100dvh-32px))] w-[min(384px,calc(100vw-32px))] flex-col overflow-hidden rounded-[24px] border border-(--lp-line) bg-white text-(--lp-text) shadow-[0_28px_70px_-18px_var(--lp-panel-shadow)]"
        >
          <header className="flex items-center gap-3 px-5 pb-1 pt-4">
            <div className="min-w-0 flex-1">
              <div className="text-[15.5px] font-semibold tracking-[-0.01em]">{NAME}</div>
              <div className="flex items-center gap-1.5 text-xs text-(--lp-subtle)">
                <span className="h-1.5 w-1.5 rounded-full bg-(--lp-live-strong)" aria-hidden />
                Live AI voice agent
              </div>
            </div>
            {voiceReady ? (
              <button
                type="button"
                onClick={inCall ? endCall : () => void startCall()}
                aria-label={inCall ? "End voice call" : "Start voice call"}
                title={inCall ? "End call" : "Talk to Priya"}
                className={`grid h-11 w-11 place-items-center rounded-full transition sm:h-9 sm:w-9 ${
                  inCall
                    ? "bg-(--lp-danger-bg) text-(--lp-danger-text) hover:bg-(--lp-danger-hover)"
                    : "bg-(--lp-go-bg) text-(--lp-go-text) hover:bg-(--lp-go-hover)"
                }`}
              >
                {inCall ? <HangUpIcon /> : <PhoneIcon />}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Minimise"
              className="grid h-11 w-11 place-items-center rounded-full sm:h-9 sm:w-9 text-(--lp-icon-2) transition hover:bg-(--lp-hover-bg)"
            >
              <ChevronIcon />
            </button>
          </header>

          <div className="flex flex-col items-center px-5 pb-3 pt-4">
            <button
              type="button"
              onClick={onOrbClick}
              disabled={!voiceReady || phase === "connecting" || phase === "listening" || phase === "hearing"}
              aria-label={phase === "idle" ? "Start talking to Priya" : phase === "speaking" || phase === "thinking" ? "Interrupt Priya" : STATUS[phase]}
              className="rounded-full outline-offset-4 disabled:cursor-default"
            >
              <VoiceOrb orbRef={orbRef} live={phase !== "idle"} thinking={phase === "thinking" || phase === "connecting"} />
            </button>
            <p className="mt-3 text-sm text-(--lp-muted)" aria-live="polite">
              {status}
            </p>
            {notice ? (
              <p role="alert" className="mt-1.5 text-center text-[12.5px] leading-snug text-(--lp-warn-text)">
                {notice}
              </p>
            ) : null}
          </div>

          <div ref={listRef} className="flex min-h-[120px] flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-2" aria-live="polite">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[85%] whitespace-pre-wrap rounded-[18px] px-3.5 py-2.5 text-[14.5px] leading-[1.5] ${
                  m.role === "agent"
                    ? "self-start rounded-bl-md bg-(--lp-bubble-agent-bg) text-(--lp-bubble-agent-text)"
                    : "self-end rounded-br-md bg-(--lp-bubble-user-bg) text-(--lp-bubble-user-text)"
                }`}
              >
                {m.pending ? <Dots /> : m.text}
              </div>
            ))}
            {busy && phase === "idle" && messages[messages.length - 1]?.role === "visitor" ? (
              <div className="self-start rounded-[18px] rounded-bl-md bg-(--lp-bubble-agent-bg) px-3.5 py-3">
                <Dots />
              </div>
            ) : null}
            {!started ? (
              <div className="mt-1 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-full border border-(--lp-chip2-border) px-3 py-1.5 text-[13px] text-(--lp-text-soft) transition hover:border-(--lp-chip2-hover-border) hover:bg-(--lp-chip2-hover-bg)"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(typing);
            }}
            className="flex gap-2 border-t border-(--lp-divider-2) p-3"
          >
            <input
              ref={inputRef}
              value={typing}
              onChange={(event) => setTyping(event.target.value)}
              maxLength={500}
              placeholder="Type a message"
              aria-label="Message Priya"
              // 16px: iPhones zoom the page into any smaller text box when it's tapped.
              className="min-w-0 flex-1 rounded-full border border-(--lp-input-border) bg-white px-4 py-2.5 text-base outline-none transition placeholder:text-(--lp-placeholder-2) focus:border-(--lp-focus)"
            />
            <button
              type="submit"
              disabled={!typing.trim() || (busy && phase === "idle")}
              className="shrink-0 rounded-full bg-(--lp-cta-bg) px-[18px] py-2.5 text-sm font-medium text-(--lp-cta-text) transition hover:bg-(--lp-cta-hover) disabled:opacity-35"
            >
              Send
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          className="flex items-center gap-2.5 rounded-full border border-(--lp-line) bg-white py-2 pl-2 pr-[18px] text-sm font-medium text-(--lp-text) shadow-[0_14px_36px_-12px_var(--lp-launcher-shadow)] transition hover:-translate-y-0.5"
        >
          <span className="relative h-9 w-9 overflow-hidden rounded-full" aria-hidden>
            <OrbLayers />
          </span>
          <span className="flex flex-col items-start leading-tight">
            <span>{inCall ? `On a call with ${NAME}` : `Talk to ${NAME}`}</span>
            <span className="flex items-center gap-1 text-[11.5px] font-normal text-(--lp-subtle)">
              <span className={`h-1.5 w-1.5 rounded-full bg-(--lp-live-strong) ${inCall ? "animate-pulse" : ""}`} />
              {inCall ? "Tap to open" : "Live AI voice agent"}
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

function Dots() {
  return (
    <span className="flex items-center gap-1" aria-label="Working">
      {[0, 1, 2].map((i) => (
        <span key={i} className="guide-dot h-1.5 w-1.5 rounded-full bg-current opacity-50" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

function PhoneIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function HangUpIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.4 19.4 0 0 1-3.33-2.67m-2.67-3.34A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.91" />
      <line x1="22" y1="2" x2="2" y2="22" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
