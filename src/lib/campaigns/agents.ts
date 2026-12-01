import type { AiEmployee } from "@/lib/database.types";

// Plain helpers, kept out of the "use client" AgentPicker: a server page that imports a function
// from a client file gets a client reference, and calling it crashes the page.

/** An agent a campaign can call with: what the picker shows of it. */
export type CampaignAgent = Pick<AiEmployee, "id" | "name" | "status">;

/** The agent a new campaign starts with: the oldest live one, or the oldest when none is live. */
export function defaultAgentId(agents: CampaignAgent[]): string {
  return (agents.find((a) => a.status === "live") ?? agents[0])?.id ?? "";
}

/**
 * The agent a saved campaign calls with. Agents come oldest first, and a campaign from before the
 * picker (none chosen) calls with the oldest, as the engine's resolveEmployeeId does.
 */
export function campaignAgentId(agents: CampaignAgent[], chosen: string | null): string {
  return chosen && agents.some((a) => a.id === chosen) ? chosen : (agents[0]?.id ?? "");
}
