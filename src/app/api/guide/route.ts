import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { NextResponse } from "next/server";

import { getGuideModel } from "@/landing/voice-guide/model";
import { GUIDE_GREETING, guideInstructions } from "@/landing/voice-guide/prompt";
import { canHear, canSpeak, ClauseSplitter, speak, speechLanguage, SPEECH_SAMPLE_RATE, transcribe } from "@/landing/voice-guide/speech";
import { clientIpFrom } from "@/lib/leads/rate-limit";

/**
 * One turn with Priya, the voice agent on the landing page. Takes what the visitor said (a WAV
 * recording) or typed, and streams back newline-delimited JSON as it happens:
 *   {type:"heard", text}            the visitor's words, for a recording
 *   {type:"text", text}             the next piece of Priya's reply
 *   {type:"audio", data, rate}      base64 16-bit PCM of the reply, when `speak` is set
 *   {type:"error", during, message} hearing, thinking or speaking failed
 *   {type:"done", reply, timings}
 * With `greet` set it voices the greeting instead.
 */

export const maxDuration = 60;

/** About 45 s of 16 kHz WAV; the page sends one utterance at a time. */
const MAX_AUDIO_BYTES = 1_500_000;
const MAX_MESSAGE_CHARS = 500;
const MAX_HISTORY_LINES = 12;

// Each turn spends speech and AI credits, and the page is public. Kept per server instance,
// so it slows a single abuser rather than guaranteeing a global limit.
const LIMIT_WINDOW_MS = 10 * 60_000;
const LIMIT_TURNS = 40;
const recentTurns = new Map<string, number[]>();

function allowTurn(ip: string): boolean {
  const now = Date.now();
  const turns = (recentTurns.get(ip) ?? []).filter((at) => now - at < LIMIT_WINDOW_MS);
  if (turns.length >= LIMIT_TURNS) return false;
  turns.push(now);
  recentTurns.set(ip, turns);
  if (recentTurns.size > 5000) recentTurns.delete(recentTurns.keys().next().value!);
  return true;
}

type HistoryLine = { role: "agent" | "visitor"; text: string };

function readHistory(raw: FormDataEntryValue | null): HistoryLine[] {
  if (typeof raw !== "string") return [];
  try {
    const lines: unknown = JSON.parse(raw);
    if (!Array.isArray(lines)) return [];
    return lines
      .filter((l): l is HistoryLine => typeof l?.text === "string" && l.text.trim() !== "")
      .map((l): HistoryLine => ({ role: l.role === "agent" ? "agent" : "visitor", text: l.text.slice(0, 1000) }))
      .slice(-MAX_HISTORY_LINES);
  } catch {
    return [];
  }
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "string" ? part : (part?.text ?? ""))).join("");
  return "";
}

/** Drops a reasoning model's <think> block (Groq's fallback model writes one) and markdown marks. */
function visibleReply(raw: string): string {
  const start = raw.trimStart();
  if ("<think>".startsWith(start) && start) return "";
  return raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/[*#`]/g, "").trimStart();
}

// The greeting is the same for everyone, so its audio is voiced once per server instance.
let greetingAudio: Buffer[] | null = null;
let greetingAudioText = "";

export async function POST(request: Request) {
  const ip = clientIpFrom(request) ?? "unknown";
  if (!allowTurn(ip)) {
    return NextResponse.json({ error: "You've talked with Priya a lot just now. Please try again in a few minutes." }, { status: 429 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Send the turn as form data." }, { status: 400 });

  const greet = form.get("greet") === "1";
  const audio = form.get("audio");
  const typed = typeof form.get("message") === "string" ? (form.get("message") as string).trim().slice(0, MAX_MESSAGE_CHARS) : "";
  const recording = audio instanceof Blob && audio.size > 0 ? audio : null;
  const wantSpeech = form.get("speak") === "1" && canSpeak();
  const history = readHistory(form.get("history"));

  if (!greet && !recording && !typed) return NextResponse.json({ error: "Say or type something first." }, { status: 400 });
  if (recording && recording.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: "That recording is too long." }, { status: 413 });
  if (recording && !canHear()) return NextResponse.json({ error: "Voice isn't available right now. Please type instead." }, { status: 503 });

  const startedAt = Date.now();
  const timings: Record<string, number> = {};
  const mark = (name: string) => {
    timings[name] ??= Date.now() - startedAt;
  };

  const encoder = new TextEncoder();
  // Stops Sarvam, Gemini and Cartesia when the visitor interrupts or leaves.
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (message: Record<string, unknown>) => {
        if (closed || abort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`));
        } catch {
          closed = true;
        }
      };

      let heardLanguage: string | null = null;
      let speechFailed = false;
      // Clauses are voiced in parallel but sent in order, one after another.
      let speaking: Promise<void> = Promise.resolve();
      const sendAudio = (chunk: Buffer) => {
        mark("firstAudio");
        send({ type: "audio", data: chunk.toString("base64"), rate: SPEECH_SAMPLE_RATE });
      };
      const say = (clause: string, keep?: Buffer[]) => {
        if (!wantSpeech || speechFailed) return;
        const voice = speak(clause, speechLanguage(clause, heardLanguage), abort.signal);
        speaking = speaking.then(async () => {
          if (speechFailed || abort.signal.aborted) return;
          try {
            for await (const chunk of voice) {
              keep?.push(chunk);
              sendAudio(chunk);
            }
          } catch (err) {
            if (abort.signal.aborted) return;
            speechFailed = true;
            console.warn("[guide] speech failed:", (err as Error).message);
            send({ type: "error", during: "speaking", message: "Priya's voice is unavailable right now, so her replies are text only." });
          }
        });
      };

      try {
        if (greet) {
          send({ type: "text", text: GUIDE_GREETING });
          if (wantSpeech && greetingAudio && greetingAudioText === GUIDE_GREETING) {
            greetingAudio.forEach(sendAudio);
          } else if (wantSpeech) {
            const voiced: Buffer[] = [];
            say(GUIDE_GREETING, voiced);
            await speaking;
            if (!speechFailed && !abort.signal.aborted) {
              greetingAudio = voiced;
              greetingAudioText = GUIDE_GREETING;
            }
          }
          send({ type: "done", reply: GUIDE_GREETING, timings });
          return;
        }

        let said = typed;
        if (recording) {
          try {
            const heard = await transcribe(recording, abort.signal);
            said = heard.text;
            heardLanguage = heard.language;
            mark("heard");
            send({ type: "heard", text: said });
          } catch (err) {
            if (abort.signal.aborted) return;
            console.warn("[guide] hearing failed:", (err as Error).message);
            send({ type: "error", during: "hearing", message: "Sorry, I couldn't hear that. Please try again or type your question." });
            return;
          }
          // Nothing understandable (a cough, a door): listen again without replying.
          if (!said) {
            send({ type: "done", reply: "", timings });
            return;
          }
        }

        const model = getGuideModel();
        if (!model) {
          send({ type: "error", during: "thinking", message: "Priya isn't available right now. Please write to us instead." });
          return;
        }

        const messages: BaseMessage[] = [new SystemMessage(guideInstructions(speechLanguage(said, heardLanguage)))];
        for (const line of history) messages.push(line.role === "agent" ? new AIMessage(line.text) : new HumanMessage(line.text));
        messages.push(new HumanMessage(said));

        const splitter = new ClauseSplitter();
        let raw = "";
        let sent = "";
        try {
          for await (const chunk of await model.stream(messages, { signal: abort.signal })) {
            raw += textOf(chunk.content);
            const visible = visibleReply(raw);
            if (visible.length <= sent.length) continue;
            const delta = visible.slice(sent.length);
            sent = visible;
            mark("firstText");
            send({ type: "text", text: delta });
            splitter.push(delta).forEach((clause) => say(clause));
          }
        } catch (err) {
          if (abort.signal.aborted) return;
          console.warn("[guide] reply failed:", (err as Error).message);
          if (!sent) {
            send({ type: "error", during: "thinking", message: "Sorry, I lost my train of thought. Please ask again." });
            return;
          }
        }

        const rest = splitter.flush();
        if (rest) say(rest);
        await speaking;
        send({ type: "done", reply: sent.trim(), timings });
        console.info("[guide] turn", { ...timings, total: Date.now() - startedAt, voice: wantSpeech, heard: Boolean(recording) });
      } finally {
        // Cancels any voicing still in flight after a failure; harmless once everything is sent.
        abort.abort();
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Already closed by the visitor leaving.
          }
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Stops proxies from holding the stream back until it ends.
      "X-Accel-Buffering": "no",
    },
  });
}
