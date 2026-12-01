/** What the deploy pages (numbers, inbound, campaigns) know about an agent and its versions. */
export type VersionChoice = { value: string; label: string; committed: boolean };
export type AgentChoice = { id: string; name: string; status: string; versions: VersionChoice[] };

/** A business phone number, as the deploy pages show and pick it. */
export type NumberChoice = { id: string; number: string; provider: string; agentId: string | null; incomingOn: boolean; status: string; channels: number };

export type DeployData = { agents: AgentChoice[]; numbers: NumberChoice[]; canManage: boolean };

/** The phone companies a number can come through (PROVIDERS in lib/numbers/numbers.ts, server-only). */
export const PROVIDER_NAMES: Record<string, string> = {
  vobiz: "Vobiz",
  exotel: "Exotel",
  plivo: "Plivo",
  tata: "Tata Tele",
  other: "Another company",
};

export function providerName(id: string): string {
  return PROVIDER_NAMES[id] ?? "Phone company";
}
