import { SimpleChatModel, type BaseChatModelParams } from "@langchain/core/language_models/chat_models";
import type { BaseMessage } from "@langchain/core/messages";

/**
 * Curvet's unified chat API (curvet.in): one key reaches many models, some of them free.
 * It answers all at once, so it is for work after a call (analysis, transcript versions),
 * never for a live reply. Native endpoint, not Curvet's OpenAI-compatible one, which
 * serves only about 15 of its models.
 */

const ROLES: Record<string, string> = { system: "system", human: "user", ai: "assistant" };
const TIMEOUT_MS = 60_000;

type CurvetParams = BaseChatModelParams & { apiKey: string; model: string; baseUrl: string; maxTokens: number; temperature: number };

class ChatCurvet extends SimpleChatModel {
  private readonly params: CurvetParams;

  constructor(params: CurvetParams) {
    // Retries 429 and 5xx; LangChain's own retry wrapper treats other errors the same way.
    super({ maxRetries: 2, ...params });
    this.params = params;
  }

  _llmType() {
    return "curvet";
  }

  async _call(messages: BaseMessage[]): Promise<string> {
    const { apiKey, model, baseUrl, maxTokens, temperature } = this.params;
    const res = await fetch(`${baseUrl}/api/v1/playground/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-app-key": apiKey },
      body: JSON.stringify({
        model,
        temperature,
        maxTokens,
        messages: messages.map((m) => ({
          role: ROLES[m.getType()] ?? "user",
          content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
        })),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const body = (await res.json().catch(() => null)) as { response?: unknown; error?: unknown } | null;
    if (!res.ok) {
      const reason = typeof body?.error === "string" ? body.error : JSON.stringify(body?.error ?? "");
      throw Object.assign(new Error(`Curvet ${res.status}: ${reason}`), { status: res.status });
    }
    if (typeof body?.response !== "string" || !body.response.trim()) throw new Error("Curvet answered with no text");
    return body.response;
  }
}

/** Curvet's chat model, or null when CURVET_APP_KEY is not set. CURVET_MODEL picks the model. */
export function getChatCurvet(maxTokens = 1500): ChatCurvet | null {
  const apiKey = process.env.CURVET_APP_KEY?.trim();
  if (!apiKey) return null;
  return new ChatCurvet({
    apiKey,
    model: process.env.CURVET_MODEL?.trim() || "qwen-235b",
    baseUrl: (process.env.CURVET_BASE_URL?.trim() || "https://node.curvet.in").replace(/\/+$/, ""),
    maxTokens,
    temperature: 0.2,
  });
}
