import { STUDIO_LANGUAGES, type StudioLanguage } from "@/lib/studio/agent-config";

import type { AgentTemplate } from "../../data/templates";

export type CreateResult = { ok: true; id: string } | { ok: false; error: string };

/** "Conversation Agent 4821": the name a new agent gets until its owner renames it. */
export function freshAgentName(): string {
  return `Conversation Agent ${1000 + Math.floor(Math.random() * 9000)}`;
}

function languageCode(label: string | undefined): StudioLanguage | null {
  const match = STUDIO_LANGUAGES.find((l) => l.label === label);
  return match ? match.code : null;
}

/** A Studio draft started from a template: its greeting, scenario and languages. */
export function draftFromTemplate(template: AgentTemplate): Record<string, unknown> {
  const [main, ...rest] = template.languages.map(languageCode).filter((c): c is StudioLanguage => c !== null);
  return {
    identity: { name: template.name, role: template.summary },
    ...(main ? { languages: { main, extra: rest } } : {}),
    script: { welcome: template.greeting, welcomeMode: "say", flow: template.scenario },
  };
}

/** Creates the agent in the Studio and returns its id. */
export async function createAgent(name: string, draft: Record<string, unknown> = {}): Promise<CreateResult> {
  try {
    const res = await fetch("/api/studio/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, draft }),
    });
    const data = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
    if (!res.ok || !data?.id) return { ok: false, error: data?.error ?? "Could not create the agent." };
    return { ok: true, id: data.id };
  } catch {
    return { ok: false, error: "Could not reach the server. Try again." };
  }
}
