/**
 * The agent's business_knowledge webhook tool: mid-call, it looks the caller's question up in the
 * business's documents (/api/voice/cartesia/knowledge). Documents are pasted into the agent's
 * prompt up to the knowledge limit, which answers fastest; only an agent whose documents don't
 * all fit gets the tool, for the rest. One tool in the platform's Cartesia account serves every
 * agent: it is made once (npm run cartesia:knowledge-tool), its id set as
 * CARTESIA_KNOWLEDGE_TOOL_ID, and the knowledge sync and Studio publishes put it on the agents
 * that need it and take it off when their documents fit again.
 */

import type { KnowledgeUsage } from "@/lib/voice/knowledge-bundle";

export const KNOWLEDGE_TOOL_NAME = "business_knowledge";
export const KNOWLEDGE_TOOL_PATH = "/api/voice/cartesia/knowledge";

/** The tool's id in Cartesia, or null before the platform has made it. */
export function knowledgeToolId(): string | null {
  return process.env.CARTESIA_KNOWLEDGE_TOOL_ID?.trim() || null;
}

/** Whether some of the documents were left out of the prompt, so the agent has to look them up. */
export function documentsCut(usage: KnowledgeUsage | null | undefined): boolean {
  return Boolean(usage?.items.some((item) => item.sent !== "all"));
}

/** The tool as Cartesia's POST /agents/tools takes it. Which agent asks comes from a system variable, never from the model. */
export function knowledgeToolDefinition(baseUrl: string, secret: string) {
  return {
    type: "webhook",
    name: KNOWLEDGE_TOOL_NAME,
    description:
      "Looks up the business's documents for what the caller asked: products, prices, offers, policies and the like. Use it when the knowledge in your instructions doesn't answer the question, before saying you will check. It answers with the passages that match.",
    pre_tool_speech: "auto",
    execution_mode: "immediate",
    response_timeout_secs: 10,
    api_schema: {
      url: `${baseUrl.replace(/\/$/, "")}${KNOWLEDGE_TOOL_PATH}`,
      method: "POST",
      request_headers: {
        "x-webhook-secret": { type: "secret", secret_value: secret, secret_description: "CARTESIA_WEBHOOK_SECRET of the AI Employee platform" },
      },
      request_body_schema: {
        type: "object",
        properties: {
          agent_id: { type: "string", dynamic_variable: "system__agent_id" },
          question: {
            type: "string",
            description: "What the caller wants to know, as a short question. Keep names, models and numbers exactly as the caller said them.",
          },
        },
        required: ["question"],
      },
    },
  };
}
