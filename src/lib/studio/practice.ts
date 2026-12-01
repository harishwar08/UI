/**
 * A Studio agent in text: the same compiled prompt and knowledge a call gets, answered by Gemini
 * one turn at a time. Practice chat uses it with the owner playing the caller; checks use it with
 * Gemini playing the caller. Nothing here places a call or touches the live agent.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { currentKnowledge } from "@/lib/cartesia/agent-knowledge";
import { answerFromKnowledge } from "@/lib/cartesia/agents";
import { KNOWLEDGE_TOOL_NAME } from "@/lib/cartesia/knowledge-tool";
import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import type { Database } from "@/lib/database.types";
import { visitsFromAnalysis } from "@/lib/studio/agent-actions";
import { STUDIO_LANGUAGES } from "@/lib/studio/agent-config";
import { usableTransfers, withSampleValues, type CompileIssue, type CompiledTransfer, type SampleLead } from "@/lib/studio/compile";
import { askJson, studioGemini, type Message, type StudioModel } from "@/lib/studio/model";
import { prepareAgent } from "@/lib/studio/publish";
import { maskedPhone } from "@/lib/studio/transfer-rules";
import { loadKnowledgeDocs } from "@/lib/voice/knowledge-bundle";

type AdminClient = SupabaseClient<Database>;

export type TranscriptLine = { role: "agent" | "caller"; text: string };

export const MAX_LINE = 1000;
export const MAX_TURNS = 40;
export const TAUGHT_FACTS = "Facts you taught it";
export const LOOKED_UP = "Documents it looked up";

/** Everything a practice turn needs: the prompt with sample values filled in, and what it may cite. */
export type PracticeAgent = {
  system: string;
  opening: string | null;
  temperature: number;
  language: string;
  sources: string[];
  // The compiled prompt's hash, so a check result can say which version it ran on.
  hash: string;
  // For an agent whose documents don't all fit in its prompt: what its lookup tool would answer.
  lookup?: (question: string) => Promise<string>;
  // Where the agent can transfer a call, numbered from 1 in the prompt.
  transfers?: CompiledTransfer[];
};

// `transferTo` is the number the call would be put through to, hidden but for its last digits, and
// `transferFor` the cases that transfer is for.
export type AgentTurn = { reply: string; sources: string[]; endCall: boolean; transferTo: string | null; transferFor: string[] | null };

const TURN = {
  type: "object",
  required: ["reply", "sources", "end_call", "transfer_to"],
  properties: {
    reply: { type: "string" },
    sources: { type: "array", items: { type: "string" } },
    end_call: { type: "boolean" },
    transfer_to: { type: "integer" },
  },
};

/**
 * The agent as a text prompt. `instructions` is the compiled prompt with its knowledge section,
 * as the live agent carries it; the practice rules go after it so the script still comes first.
 */
export function practicePrompt(input: {
  instructions: string;
  opening: string | null;
  business: { name: string; industry: string | null };
  lead?: SampleLead;
  sources: string[];
  transfers?: CompiledTransfer[];
}): string {
  const fill = (text: string) => withSampleValues(text, input.business, input.lead);
  const opening = input.opening ? fill(input.opening) : null;
  return [
    fill(input.instructions),
    "# Practice in text",
    "This conversation is in text instead of a phone call, so the business can try the script above. Behave exactly as you would on the call: the same language, the same steps and the same rules.",
    opening ? `You have already said your opening line: "${opening}". Carry on from the caller's reply.` : "The caller speaks first.",
    'Answer in JSON. "reply" is only the words you would say aloud on the call. "end_call" is true when you would end the call after saying them.',
    input.sources.length
      ? `"sources" names what your reply took facts from, using these exact names: ${input.sources.map((s) => `"${s}"`).join(", ")}. Leave it empty when the reply used none.`
      : '"sources" is always empty.',
    input.transfers?.length
      ? [
          '"transfer_to" is the number of the transfer you make after saying your reply, from this list, or 0 when you don\'t transfer:',
          ...input.transfers.map((t, i) => `${i + 1}. ${fill(t.cases.join("; or "))}`),
        ].join("\n")
      : '"transfer_to" is always 0.',
  ].join("\n\n");
}

/**
 * Reads the agent for practice: compiles `draft` (the editor's unsaved edits, or the saved draft)
 * with the business's training, and adds its knowledge section as a publish would.
 */
export async function loadPracticeAgent(
  supabase: AdminClient,
  employeeId: string,
  draft: unknown,
  lead?: SampleLead
): Promise<{ agent: PracticeAgent } | { error: string; errors?: CompileIssue[] }> {
  const prepared = await prepareAgent(supabase, employeeId, draft);
  if ("error" in prepared) return { error: prepared.error };
  const { compiled, employee, business, training } = prepared;
  if (compiled.errors.length) return { error: "Fix the problems shown first.", errors: compiled.errors };
  const transfers = usableTransfers(prepared.draft, prepared);

  // Practice can't send WhatsApp; it does look documents up, as the live agent would.
  const options = { whatsappDuringCall: false, calendarVisits: visitsFromAnalysis(prepared.draft.actions) };
  const [knowledge, docs] = await Promise.all([currentKnowledge(supabase, employee, options), loadKnowledgeDocs(supabase, employee)]);
  const section = knowledge.text;
  const sources = [
    ...docs.map((d) => d.name),
    ...(training.some((t) => t.kind === "fact") ? [TAUGHT_FACTS] : []),
    ...(knowledge.lookup ? [LOOKED_UP] : []),
  ];
  const language = STUDIO_LANGUAGES.find((l) => l.code === compiled.config.language.primary)?.label ?? "the agent's language";
  return {
    agent: {
      system: practicePrompt({ instructions: mergeKnowledgeSection(compiled.config.instructions, section), opening: compiled.config.initial_message, business, lead, sources, transfers }),
      opening: compiled.config.initial_message ? withSampleValues(compiled.config.initial_message, business, lead) : null,
      temperature: compiled.config.model.temperature,
      language,
      sources,
      hash: compiled.hash,
      transfers,
      ...(knowledge.lookup
        ? { lookup: (question: string) => answerFromKnowledge(supabase, { employeeId, employeeName: employee.name, businessId: employee.business_id }, question) }
        : {}),
    },
  };
}

/**
 * A transcript as chat messages. The opening line is in the system prompt, so the model's history
 * starts with the caller; two lines in a row from one side (a reply that failed) become one.
 */
export function toMessages(system: string, transcript: TranscriptLine[]): Message[] {
  const lines = transcript[0]?.role === "agent" ? transcript.slice(1) : transcript;
  const messages: Message[] = [["system", system]];
  for (const line of lines) {
    const role = line.role === "agent" ? "ai" : "human";
    const last = messages[messages.length - 1];
    if (last[0] === role) last[1] = `${last[1]}\n${line.text}`;
    else messages.push([role, line.text]);
  }
  return messages;
}

/** Cleans a transcript sent from the browser. */
export function readTranscript(value: unknown): TranscriptLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((line) => {
      const l = (line ?? {}) as Record<string, unknown>;
      return { role: l.role === "agent" ? "agent" : "caller", text: typeof l.text === "string" ? l.text.trim().slice(0, MAX_LINE) : "" } as TranscriptLine;
    })
    .filter((l) => l.text)
    .slice(-MAX_TURNS);
}

/** The sample lead sent from the browser, or the default one. */
export function readSampleLead(value: unknown): SampleLead | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) : "");
  return { name: text(v.name, 60), enquiry: text(v.enquiry, 200) };
}

export function practiceModel(temperature: number): StudioModel | null {
  return studioGemini(TURN, temperature);
}

/**
 * What the lookup tool finds for the caller's last line, as a call would get it mid-turn, added
 * below the prompt for this turn only. Nothing when the agent has no lookup or it failed.
 */
async function lookedUp(agent: PracticeAgent, transcript: TranscriptLine[]): Promise<string> {
  const question = transcript.at(-1)?.role === "caller" ? transcript.at(-1)!.text : "";
  if (!agent.lookup || !question) return "";
  const found = await agent.lookup(question).catch(() => "");
  return found ? `\n\n# Looked up\nYou used the ${KNOWLEDGE_TOOL_NAME} tool for the caller's last line. It answered:\n${found}` : "";
}

/** The agent's next line, or null when the model couldn't answer. Sources are kept only when they name a real document. */
export async function agentTurn(model: StudioModel, agent: PracticeAgent, transcript: TranscriptLine[]): Promise<AgentTurn | null> {
  const answer = await askJson(model, toMessages(agent.system + (await lookedUp(agent, transcript)), transcript), "practice");
  const reply = typeof answer?.reply === "string" ? answer.reply.trim().slice(0, MAX_LINE) : "";
  if (!reply) return null;
  const named = Array.isArray(answer?.sources) ? answer.sources.filter((s): s is string => typeof s === "string") : [];
  // Only a transfer on the agent's list counts; a made-up one is ignored.
  const transfer = typeof answer?.transfer_to === "number" ? agent.transfers?.[answer.transfer_to - 1] : undefined;
  return {
    reply,
    sources: agent.sources.filter((s) => named.some((n) => n.trim().toLowerCase() === s.toLowerCase())),
    endCall: answer?.end_call === true || !!transfer,
    transferTo: transfer ? maskedPhone(transfer.number) : null,
    transferFor: transfer ? transfer.cases : null,
  };
}
