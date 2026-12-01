/**
 * The model calls behind the Studio's AI helpers, practice chat and checks. Each answers in a
 * fixed JSON shape; StudioModel is the small part of a chat model they use, so tests can stand
 * in for one.
 */

import { getChatGroq } from "@/lib/rag/qa-engine";
import { getGeminiModel, replyText, type GeminiOptions } from "@/lib/voice/analysis-model";

// A message's content is text, or text and pictures for a model that reads images (teach.ts).
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: string };
export type Message = ["system" | "human" | "ai", string | ContentPart[]];

// `timeout` (ms) aborts the call, the model's own retries included.
export type StudioModel = { invoke(messages: Message[], options?: { timeout?: number }): Promise<{ content: unknown }> };

const SARVAM_API = "https://api.sarvam.ai";
const SARVAM_ROLES = { system: "system", human: "user", ai: "assistant" } as const;
// sarvam-105b-conversations answers a practice turn in about 1.5 s and is the model live calls use;
// it reads no pictures, so a message with one goes to gemma4. Its answers stop at 8,192 tokens.
const SARVAM_MAX_TOKENS = 8192;
const SARVAM_TIMEOUT_MS = 60_000;

/** Sarvam's chat, told the JSON shape in the prompt (it has no schema setting), or null without SARVAM_API_KEY. */
function studioSarvam(schema: object, temperature: number, maxTokens: number): StudioModel | null {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) return null;
  const shape = `Answer with only one JSON object that fits this JSON schema, and no other text:
${JSON.stringify(schema)}`;
  return {
    async invoke(messages, options) {
      const pictures = messages.some(([, content]) => Array.isArray(content) && content.some((p) => p.type === "image_url"));
      const model = pictures ? "gemma4" : process.env.STUDIO_SARVAM_MODEL?.trim() || "sarvam-105b-conversations";
      const res = await fetch(`${SARVAM_API}/${model === "sarvam-105b-conversations" ? "v1" : "v2"}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: Math.min(maxTokens, SARVAM_MAX_TOKENS),
          messages: [
            ...messages.map(([role, content]) => ({
              role: SARVAM_ROLES[role],
              content: typeof content === "string" ? content : content.map((p) => (p.type === "text" ? p : { type: "image_url", image_url: { url: p.image_url } })),
            })),
            { role: "system", content: shape },
          ],
        }),
        signal: AbortSignal.timeout(options?.timeout ?? SARVAM_TIMEOUT_MS),
      });
      const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[]; error?: { message?: string } } | null;
      if (!res.ok) throw new Error(`Sarvam ${res.status}: ${body?.error?.message ?? ""}`);
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) throw new Error("Sarvam answered with no text");
      return { content };
    },
  };
}

/**
 * A model answering in `schema`'s JSON shape: Sarvam first, then Groq, then Gemini (Vertex billing
 * off since 2026-11-14, so it only answers if that comes back). Null when none is set up.
 * Most answers run to about 2,000 tokens at most; the default room keeps thinking from cutting them off.
 */
export function studioGemini(schema: object, temperature: number, maxOutputTokens = 8192): StudioModel | null {
  const shape = `Answer with only one JSON object that fits this JSON schema, and no other text:
${JSON.stringify(schema)}`;
  const groq = getChatGroq(undefined, undefined, Math.min(maxOutputTokens, 8192));
  const models: StudioModel[] = [
    studioSarvam(schema, temperature, maxOutputTokens),
    groq && { invoke: (messages: Message[], options?: { timeout?: number }) => groq.invoke([...messages, ["system", shape]], options) },
    getGeminiModel(maxOutputTokens, { responseMimeType: "application/json", responseSchema: schema as GeminiOptions["responseSchema"], temperature }),
  ].filter((m): m is StudioModel => !!m);
  if (!models.length) return null;
  return {
    async invoke(messages, options) {
      let last: unknown;
      for (const model of models) {
        try {
          return await model.invoke(messages, options);
        } catch (err) {
          last = err;
          console.warn(`[Studio] model failed, trying the next: ${(err as Error).message}`);
        }
      }
      throw last;
    },
  };
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The JSON object in a model's answer, or null when there isn't one. */
export function parseJsonObject(content: unknown): Record<string, unknown> | null {
  const json = replyText(content).match(/\{[\s\S]*\}/);
  if (!json) return null;
  try {
    return obj(JSON.parse(json[0]));
  } catch {
    return null;
  }
}

/** Asks once more when the answer isn't readable JSON; null after two unreadable answers or failures. */
export async function askJson(model: StudioModel, messages: Message[], label: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let content: unknown;
    try {
      content = (await model.invoke(messages)).content;
    } catch (err) {
      console.warn(`[Studio ${label}] Model failed (attempt ${attempt + 1}): ${(err as Error).message}`);
      continue;
    }
    const answer = parseJsonObject(content);
    if (answer) return answer;
    messages = [...messages, ["ai", replyText(content)], ["human", "That wasn't JSON in the shape asked for. Answer again with the whole JSON."]];
  }
  return null;
}
