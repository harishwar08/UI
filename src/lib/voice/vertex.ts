import type { BaseLanguageModelInput } from "@langchain/core/language_models/base";
import type { BaseMessage } from "@langchain/core/messages";
import type { Runnable } from "@langchain/core/runnables";

// Kept apart from analysis-model.ts so the landing page's voice guide can use these without the
// knowledge-base code that the call analysis pulls in.

/** A chat model for reading calls: Gemini on Vertex AI when configured, Groq otherwise or as its fallback. */
export type AnalysisModel = Runnable<BaseLanguageModelInput, BaseMessage>;

type ServiceAccount = { client_email: string; private_key: string; project_id: string };

/**
 * The service-account key from GOOGLE_VERTEX_CREDENTIALS, pasted either as the JSON file's
 * contents or base64 of it (easier to keep on one line in Vercel).
 */
export function vertexServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_VERTEX_CREDENTIALS?.trim();
  if (!raw) return null;
  try {
    const key = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    if (key?.client_email && key?.private_key && key?.project_id) return key as ServiceAccount;
  } catch {
    // Reported below; a broken key must not stop calls being saved.
  }
  console.warn("[AI] GOOGLE_VERTEX_CREDENTIALS is not a service-account key; using Groq.");
  return null;
}
