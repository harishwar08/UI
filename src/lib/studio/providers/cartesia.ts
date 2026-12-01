/**
 * The Studio's writer for Cartesia managed agents (/v1/agents). It only ever changes agents a
 * Studio config claims: before every update or delete it finds the agent in agent_configs,
 * owned_by_platform, and refuses otherwise. An agent made before the Studio is claimed only
 * when its owner brings it in (adopt.ts); until then only the knowledge sync in
 * src/lib/cartesia/agent-knowledge.ts touches it.
 *
 * Settled by the Phase 2 spike (scripts/fixtures/cartesia/): PATCH merges into the saved config
 * and saves a version, version_description is refused unless the config changes, extra
 * languages go as [{code}], and config.event_webhook_id attaches our webhook directly.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { CARTESIA_API } from "@/lib/cartesia/api";
import { cartesiaHeaders } from "@/lib/cartesia/client";
import type { Database } from "@/lib/database.types";
import type { CompiledAgentConfig, ProviderAgent, ProviderVersion, StudioProvider } from "@/lib/studio/providers/types";

type AdminClient = SupabaseClient<Database>;

const TIMEOUT_MS = 15_000;
const AGENT_ID = /^agent_[A-Za-z0-9]{6,64}$/;

export class CartesiaStudioError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "CartesiaStudioError";
  }
}

async function cartesia(path: string, init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}) {
  const method = init.method ?? "GET";
  const res = await fetch(`${CARTESIA_API}${path}`, {
    method,
    headers: cartesiaHeaders(),
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 204) return null;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.message || body?.title;
    throw new CartesiaStudioError(`Cartesia answered ${res.status} to ${method} ${path}${detail ? `: ${detail}` : ""}`, res.status);
  }
  return body;
}

function toAgent(body: unknown): ProviderAgent {
  const b = (body ?? {}) as Record<string, unknown>;
  const version = (b.version ?? {}) as Record<string, unknown>;
  if (typeof b.id !== "string" || !b.config || typeof version.id !== "string") {
    throw new CartesiaStudioError("Cartesia sent an agent without its id, config or version", 502);
  }
  return {
    id: b.id,
    name: typeof b.name === "string" ? b.name : "",
    config: b.config as Record<string, unknown>,
    version: {
      id: version.id,
      description: typeof version.description === "string" ? version.description : null,
      createdAt: typeof version.created_at === "string" ? version.created_at : "",
    },
  };
}

function withWebhook(config: CompiledAgentConfig, webhookId: string | null) {
  return webhookId ? { ...config, event_webhook_id: webhookId } : config;
}

function checkedId(agentId: string): string {
  if (!AGENT_ID.test(agentId)) throw new CartesiaStudioError(`"${agentId}" is not a Cartesia agent id`, 400);
  return agentId;
}

/**
 * Throws unless the agent belongs to one Studio agent: a Studio config claims it (one the Studio
 * created, or one its owner brought into the Studio), and no other AI employee calls through it.
 * An agent two employees share is refused, since one owner's publish would change the other's calls.
 */
export async function assertPlatformOwned(supabase: AdminClient, agentId: string): Promise<void> {
  checkedId(agentId);
  const [claims, linked] = await Promise.all([
    supabase
      .from("agent_configs")
      .select("ai_employee_id")
      .eq("owned_by_platform", true)
      .or(`provider_agent_id.eq.${agentId},preview_agent_id.eq.${agentId}`)
      .limit(1),
    supabase.from("ai_employees").select("id").eq("cartesia_agent_id", agentId).limit(5),
  ]);
  const error = claims.error ?? linked.error;
  if (error) throw new CartesiaStudioError(`Couldn't check who owns agent ${agentId}: ${error.message}`, 500);
  const owner = claims.data?.[0]?.ai_employee_id;
  if (!owner) throw new CartesiaStudioError(`Agent ${agentId} isn't in the Studio, so the Studio won't change it`, 403);
  if ((linked.data ?? []).some((e) => e.id !== owner)) {
    throw new CartesiaStudioError(`Agent ${agentId} also takes calls for another agent, so the Studio won't change it`, 403);
  }
}

export function cartesiaStudioProvider(supabase: AdminClient): StudioProvider {
  return {
    async createAgent({ name, description, config, webhookId, claim }) {
      const agent = toAgent(
        await cartesia("/v1/agents", { method: "POST", body: { name: name.slice(0, 64), description, config: withWebhook(config, webhookId) } })
      );
      try {
        await claim(agent.id);
      } catch (err) {
        // Only this call knows the agent is new and nobody's: remove it rather than leave an orphan.
        await cartesia(`/v1/agents/${agent.id}`, { method: "DELETE" }).catch((cleanup) =>
          console.error(`[Studio] couldn't remove unclaimed agent ${agent.id}: ${(cleanup as Error).message}`)
        );
        throw err;
      }
      return agent;
    },

    async updateAgent(agentId, config, versionDescription, webhookId) {
      await assertPlatformOwned(supabase, agentId);
      return toAgent(
        await cartesia(`/v1/agents/${agentId}`, {
          method: "PATCH",
          body: {
            config: withWebhook(config, webhookId),
            ...(versionDescription === null ? {} : { version_description: versionDescription.slice(0, 500) }),
          },
        })
      );
    },

    async getAgent(agentId) {
      return toAgent(await cartesia(`/v1/agents/${checkedId(agentId)}`));
    },

    async listVersions(agentId, options = {}) {
      const params = new URLSearchParams();
      if (options.limit) params.set("limit", String(options.limit));
      if (options.startingAfter) params.set("starting_after", options.startingAfter);
      const query = params.toString() ? `?${params}` : "";
      const body = (await cartesia(`/v1/agents/${checkedId(agentId)}/versions${query}`)) as { data?: unknown[]; has_more?: boolean } | null;
      const versions: ProviderVersion[] = (body?.data ?? []).map((item) => {
        const v = item as Record<string, unknown>;
        return {
          id: String(v.id),
          description: typeof v.description === "string" ? v.description : null,
          createdAt: typeof v.created_at === "string" ? v.created_at : "",
          config: (v.config ?? {}) as Record<string, unknown>,
        };
      });
      return { versions, hasMore: body?.has_more === true };
    },

    async deleteAgent(agentId) {
      await assertPlatformOwned(supabase, agentId);
      await cartesia(`/v1/agents/${agentId}`, { method: "DELETE" });
    },
  };
}
