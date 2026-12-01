/**
 * The agent's send_whatsapp webhook tool: mid-call, it asks the platform to send the business's
 * AiSensy campaign to the caller (/api/voice/cartesia/whatsapp). One tool in the platform's
 * Cartesia account serves every agent; it is made once (npm run cartesia:whatsapp-tool), its id
 * set as CARTESIA_WHATSAPP_TOOL_ID, and agent sync puts it on the agents whose business sends
 * during calls (agent-knowledge.ts), so no other agent ever sees it.
 */

export const WHATSAPP_TOOL_NAME = "send_whatsapp";
export const WHATSAPP_TOOL_PATH = "/api/voice/cartesia/whatsapp";

/** The tool's id in Cartesia, or null before the platform has made it. */
export function whatsAppToolId(): string | null {
  return process.env.CARTESIA_WHATSAPP_TOOL_ID?.trim() || null;
}

/** The tool as Cartesia's POST /agents/tools takes it. The call's own facts come from system variables, never from the model. */
export function whatsAppToolDefinition(baseUrl: string, secret: string) {
  return {
    type: "webhook",
    name: WHATSAPP_TOOL_NAME,
    description:
      "Sends the customer the business's WhatsApp message right now, during the call. Use it only when your instructions say to, and only once per call. It answers with what to tell the customer.",
    pre_tool_speech: "auto",
    execution_mode: "immediate",
    response_timeout_secs: 20,
    api_schema: {
      url: `${baseUrl.replace(/\/$/, "")}${WHATSAPP_TOOL_PATH}`,
      method: "POST",
      request_headers: {
        "x-webhook-secret": { type: "secret", secret_value: secret, secret_description: "CARTESIA_WEBHOOK_SECRET of the AI Employee platform" },
      },
      request_body_schema: {
        type: "object",
        properties: {
          agent_id: { type: "string", dynamic_variable: "system__agent_id" },
          call_id: { type: "string", dynamic_variable: "system__conversation_id" },
          direction: { type: "string", dynamic_variable: "system__call_direction" },
          caller_number: { type: "string", dynamic_variable: "system__caller_id" },
          called_number: { type: "string", dynamic_variable: "system__called_number" },
          phone: {
            type: "string",
            description:
              "Only if the customer gave a different number for WhatsApp: that number with its country code, e.g. +919876543210. Leave empty to use the number they are calling on.",
          },
          asked_for: {
            type: "string",
            description: "What the customer asked to receive, in English, e.g. 'price list' or 'floor plan photos'. Leave empty if they just want the details.",
          },
        },
        required: [],
      },
    },
  };
}

/**
 * The ids in an agent's config.tools, whichever way Cartesia lists them. Null when it sent no
 * list: writing one then could drop tools the agent has, such as its knowledge lookup.
 */
export function toolIds(tools: unknown): string[] | null {
  if (!Array.isArray(tools)) return null;
  return tools
    .map((tool) => (typeof tool === "string" ? tool : tool && typeof tool === "object" ? (tool as { id?: unknown }).id : null))
    .filter((id): id is string => typeof id === "string" && Boolean(id));
}
