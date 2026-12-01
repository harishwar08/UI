/**
 * Learning from real calls (Phase 9.1): after a Studio agent's call, Gemini looks for the moments
 * it didn't know, got wrong, dodged or struggled, and proposes a fact or rule for each. They wait
 * in training_suggestions for the owner, who fills in what only they know before accepting
 * (suggestions.ts). The quote comes from the transcript itself, never from the model, and a
 * moment already taught or waiting is left out.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { CallTranscriptTurn, Database, TrainingSuggestion } from "@/lib/database.types";
import { askJson, studioGemini, type StudioModel } from "@/lib/studio/model";
import { MOMENTS_PROMPT } from "@/lib/studio/prompts/moments";
import { listTraining } from "@/lib/studio/training";
import { cleanContent, type TrainingKind } from "@/lib/studio/training-list";

type AdminClient = SupabaseClient<Database>;

export const MOMENT_LIMITS = {
  // Moments taken from one call, and suggestions an agent can have waiting before calls stop adding more.
  perCall: 3,
  pending: 30,
  // A call needs this many customer lines to be worth reviewing.
  callerTurns: 2,
  // How much of a call the review reads.
  turns: 120,
  lineChars: 400,
  quote: 1_000,
} as const;

export type MomentProblem = TrainingSuggestion["problem"];
const PROBLEMS: MomentProblem[] = ["didnt_know", "wrong_answer", "dodged", "struggled"];

const MOMENT = {
  type: "object",
  required: ["turn", "problem", "kind", "text", "covered_by"],
  properties: {
    turn: { type: "integer" },
    problem: { type: "string", enum: PROBLEMS },
    kind: { type: "string", enum: ["fact", "rule"] },
    text: { type: "string" },
    covered_by: { type: "integer" },
  },
};
const MOMENTS = { type: "object", required: ["moments"], properties: { moments: { type: "array", items: MOMENT } } };

export type Moment = { quote: string; atSeconds: number | null; problem: MomentProblem; kind: TrainingKind; text: string };

function oneLine(text: string, chars: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, chars);
}

function withEnglish(words: string, turn: CallTranscriptTurn, chars: number): string {
  const text = oneLine(words, chars);
  const english = turn.english ? oneLine(turn.english, chars) : "";
  return english && english !== text ? `${text} [${english}]` : text;
}

/** A line as said, with its English when the transcript has one that differs. */
function said(turn: CallTranscriptTurn, chars: number): string {
  return withEnglish(turn.en_text, turn, chars);
}

/**
 * A line as the owner reads it in a quote: in English letters (Tanglish for a Telugu call)
 * when the transcript has that version, else as said, with its English.
 */
function shown(turn: CallTranscriptTurn, chars: number): string {
  return withEnglish(turn.latin?.trim() ? turn.latin : turn.en_text, turn, chars);
}

function secondsOf(turn: CallTranscriptTurn): number | null {
  const at = turn.at ?? turn.start;
  return typeof at === "number" && Number.isFinite(at) ? Math.max(0, Math.floor(at)) : null;
}

/** The call as the review reads it: numbered lines, customer and agent. */
export function numberedTranscript(transcript: CallTranscriptTurn[]): string {
  return transcript
    .slice(0, MOMENT_LIMITS.turns)
    .map((turn, i) => `${i + 1}. ${turn.role === "user" ? "Customer" : "Agent"}: ${said(turn, MOMENT_LIMITS.lineChars)}`)
    .join("\n");
}

/** The customer's line and the agent's answer to it, as the owner reads the moment. */
function quoteAt(transcript: CallTranscriptTurn[], index: number): string {
  const answer = transcript.slice(index + 1).find((t) => t.role === "agent" && t.en_text.trim());
  const lines = [`Customer: ${shown(transcript[index], MOMENT_LIMITS.lineChars)}`];
  if (answer) lines.push(`Agent: ${shown(answer, MOMENT_LIMITS.lineChars)}`);
  return lines.join("\n").slice(0, MOMENT_LIMITS.quote);
}

/**
 * A saved quote in English letters. One saved in the customer's script (before quotes were
 * written this way, or before the call had its English-letters version) is made again from
 * the call's transcript; one whose customer line isn't found there stays as saved.
 */
export function requote(quote: string, transcript: CallTranscriptTurn[] | null, atSeconds: number | null): string {
  const first = quote.split("\n")[0] ?? "";
  if (!first.startsWith("Customer: ") || !transcript?.length) return quote;
  const line = first.slice("Customer: ".length);
  const read = transcript.slice(0, MOMENT_LIMITS.turns);
  const matches = read.flatMap((turn, i) => {
    const text = turn.role === "user" ? oneLine(turn.en_text, MOMENT_LIMITS.lineChars) : "";
    return text && (line === text || line.startsWith(`${text} [`)) ? [i] : [];
  });
  // The same words said twice, such as "Hello": the turn at the moment's time.
  const index = matches.find((i) => secondsOf(read[i]) === atSeconds) ?? matches[0];
  return index === undefined ? quote : quoteAt(read, index);
}

/**
 * The model's moments made safe to save: each on a customer line that exists, with a known
 * problem and kind, one per line, none already covered by one of the `known` items.
 */
export function readMoments(answer: Record<string, unknown>, transcript: CallTranscriptTurn[], known: number): Moment[] {
  const items = Array.isArray(answer.moments) ? answer.moments : [];
  const read = transcript.slice(0, MOMENT_LIMITS.turns);
  const turns = new Set<number>();
  const texts = new Set<string>();
  const moments: Moment[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const turn = typeof item.turn === "number" && Number.isInteger(item.turn) ? item.turn : 0;
    const line = read[turn - 1];
    if (!line || line.role !== "user" || !line.en_text.trim() || turns.has(turn)) continue;
    const covered = typeof item.covered_by === "number" && item.covered_by >= 1 && item.covered_by <= known;
    const problem = PROBLEMS.find((p) => p === item.problem);
    const text = cleanContent(item.text);
    if (covered || !problem || !text || texts.has(text.toLowerCase())) continue;
    turns.add(turn);
    texts.add(text.toLowerCase());
    moments.push({
      quote: quoteAt(read, turn - 1),
      atSeconds: secondsOf(line),
      problem,
      kind: item.kind === "rule" ? "rule" : "fact",
      text,
    });
    if (moments.length === MOMENT_LIMITS.perCall) break;
  }
  return moments;
}

export type SuggestResult = { added: number } | { skipped: string };

/**
 * Reviews a finished call of a Studio agent and saves what the owner should teach it. A call
 * already reviewed, too short to learn from, or of an agent with a full queue is left alone.
 */
export async function suggestFromCall(
  supabase: AdminClient,
  call: { attemptId: string; employeeId: string; transcript: CallTranscriptTurn[] | null },
  model?: StudioModel | null
): Promise<SuggestResult> {
  const transcript = call.transcript ?? [];
  if (transcript.filter((t) => t.role === "user" && t.en_text.trim()).length < MOMENT_LIMITS.callerTurns) return { skipped: "too short to learn from" };

  const { data: config, error } = await supabase.from("agent_configs").select("business_id, owned_by_platform").eq("ai_employee_id", call.employeeId).maybeSingle();
  if (error) throw new Error(`Couldn't read the agent's Studio config: ${error.message}`);
  if (!config?.owned_by_platform) return { skipped: "not a Studio agent" };

  const [reviewed, pending, items, { data: business }, { data: employee }] = await Promise.all([
    supabase.from("training_suggestions").select("id").eq("call_attempt_id", call.attemptId).limit(1),
    supabase
      .from("training_suggestions")
      .select("proposed_kind, proposed_content")
      .eq("ai_employee_id", call.employeeId)
      .eq("status", "pending")
      .limit(MOMENT_LIMITS.pending),
    listTraining(supabase, config.business_id, call.employeeId),
    supabase.from("businesses").select("name, industry").eq("id", config.business_id).maybeSingle(),
    supabase.from("ai_employees").select("name").eq("id", call.employeeId).maybeSingle(),
  ]);
  if (reviewed.error || pending.error) throw new Error(`Couldn't read the agent's suggestions: ${(reviewed.error ?? pending.error)!.message}`);
  if (reviewed.data?.length) return { skipped: "already reviewed" };
  const room = MOMENT_LIMITS.pending - (pending.data?.length ?? 0);
  if (room <= 0) return { skipped: "the agent's suggestions are full" };

  const ai = model === undefined ? studioGemini(MOMENTS, 0.2) : model;
  if (!ai) return { skipped: "AI isn't set up on this platform" };

  const known = [
    ...items.filter((i) => !i.archived).map((i) => `[${i.kind}] ${i.content}`),
    ...(pending.data ?? []).map((p) => `[${p.proposed_kind}, waiting] ${p.proposed_content}`),
  ];
  const about = `Business: ${business?.name ?? "the business"}${business?.industry ? ` (${business.industry})` : ""}. Agent: ${employee?.name ?? "the agent"}.`;
  const taught = known.length ? `Already taught or waiting, numbered:\n${known.map((k, i) => `${i + 1}. ${k}`).join("\n")}` : "Already taught or waiting: nothing yet.";
  const answer = await askJson(ai, [["system", MOMENTS_PROMPT], ["human", `${about}\n\n${taught}\n\nTranscript:\n${numberedTranscript(transcript)}`]], "moments");
  if (!answer) return { skipped: "the AI didn't answer" };

  const moments = readMoments(answer, transcript, known.length).slice(0, room);
  if (!moments.length) return { added: 0 };
  const { error: saveError } = await supabase.from("training_suggestions").insert(
    moments.map((m) => ({
      business_id: config.business_id,
      ai_employee_id: call.employeeId,
      call_attempt_id: call.attemptId,
      quote: m.quote,
      at_seconds: m.atSeconds,
      problem: m.problem,
      proposed_kind: m.kind,
      proposed_content: m.text,
    }))
  );
  if (saveError) throw new Error(`Couldn't save the suggestions: ${saveError.message}`);
  return { added: moments.length };
}
