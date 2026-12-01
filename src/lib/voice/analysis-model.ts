import { ChatVertexAI } from "@langchain/google-vertexai";

import { getChatGroq } from "@/lib/rag/qa-engine";
import { getChatCurvet } from "@/lib/voice/curvet";
import { vertexServiceAccount, type AnalysisModel } from "@/lib/voice/vertex";

/**
 * The model behind call summaries, verdicts, callback times and transcript translations,
 * which run after every call. Curvet answers first when CURVET_APP_KEY is set; Groq's free
 * tier refuses these when several calls end together, so it is the backup, and Gemini on
 * Vertex AI (billing off since 2026-11-14) is tried last.
 */
export function getAnalysisModel(maxTokens = 1500): AnalysisModel | null {
  // Gemini's thinking counts against this limit; the room keeps the JSON answer from being cut off.
  const models = [
    getChatCurvet(maxTokens),
    getChatGroq(undefined, undefined, maxTokens),
    getGeminiModel(Math.max(maxTokens, 8192)),
  ].filter((m) => m !== null);
  const [first, ...rest] = models;
  if (!first) return null;
  return rest.length ? first.withFallbacks(rest) : first;
}

export type GeminiOptions = Partial<NonNullable<ConstructorParameters<typeof ChatVertexAI>[0]>>;

/** Gemini on Vertex AI, or null when GOOGLE_VERTEX_CREDENTIALS is not set. `options` add to or override the defaults. */
export function getGeminiModel(maxOutputTokens: number, options: GeminiOptions = {}): ChatVertexAI | null {
  const account = vertexServiceAccount();
  if (!account) return null;

  return new ChatVertexAI({
    // Flash-Lite answers in about 2s with the same outcomes and callback times; gemini-3.8-flash took
    // 10-60s (it thinks first), and Cartesia's webhook waits on this analysis before it is answered.
    model: process.env.GOOGLE_VERTEX_MODEL?.trim() || "gemini-3.5-flash-lite",
    location: process.env.GOOGLE_VERTEX_LOCATION?.trim() || "global",
    temperature: 0.2,
    maxOutputTokens,
    maxRetries: 2,
    authOptions: {
      credentials: { client_email: account.client_email, private_key: account.private_key },
      projectId: account.project_id,
    },
    ...options,
  });
}

/** A reply's text, leaving out any reasoning parts a model sends alongside it. */
export function replyText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (typeof part === "string" ? part : part?.type === "text" ? (part.text ?? "") : "")).join("");
}
