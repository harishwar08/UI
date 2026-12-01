/**
 * Publishing a Studio agent: compile its draft, add the business's knowledge and the agent's
 * tools, write it to the voice provider, and record what went live. The first publish creates
 * the provider agent and links it to the employee, so today's dispatch, webhook, analysis and
 * billing use it unchanged. Each publish that changes what callers hear keeps a version
 * (versions.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { connectAgentToPlatform, platformWebhookId } from "@/lib/cartesia/account";
import { withAgentLease } from "@/lib/cartesia/agent-lease";
import { currentKnowledge } from "@/lib/cartesia/agent-knowledge";
import { knowledgeToolId } from "@/lib/cartesia/knowledge-tool";
import { mergeKnowledgeSection } from "@/lib/cartesia/knowledge-section";
import { toolIds, whatsAppToolId } from "@/lib/cartesia/whatsapp-tool";
import type { AiEmployee, Database } from "@/lib/database.types";
import { hasCallingNumber, NO_NUMBER_TO_GO_LIVE } from "@/lib/numbers/lines";
import { visitsFromAnalysis, whatsappDuringCallOn } from "@/lib/studio/agent-actions";
import { DEFAULT_AGENT_CONFIG, sanitizeAgentConfig, type AgentConfig } from "@/lib/studio/agent-config";
import { compileAgent, type CompileIssue, type CompileResult, type TrainingInput } from "@/lib/studio/compile";
import { clearDrift, liveDifferences } from "@/lib/studio/drift";
import type { Pronunciation } from "@/lib/studio/pronunciation-rules";
import { listPronunciations, pronunciationDictionary } from "@/lib/studio/pronunciations";
import { CartesiaStudioError, cartesiaStudioProvider } from "@/lib/studio/providers/cartesia";
import type { CompiledAgentConfig, ProviderAgent, StudioProvider } from "@/lib/studio/providers/types";
import { listVerifiedNumbers, transfersLive } from "@/lib/studio/transfer-numbers";
import { changeSummary, liveVersion, nextVersionNumber, recordVersion, versionDescription } from "@/lib/studio/versions";
import { voiceAllowed, voiceProblem } from "@/lib/studio/voice-access";
import { wantsWhatsAppTool } from "@/lib/whatsapp/briefing";

type AdminClient = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PublishResult =
  | { ok: true; agentId: string; versionId: string | null; version: number | null; created: boolean; unchanged: boolean; warnings: CompileIssue[] }
  | { ok: false; error: string; errors?: CompileIssue[]; warnings?: CompileIssue[] };

function fail(error: string, extra: Partial<Extract<PublishResult, { ok: false }>> = {}): PublishResult {
  return { ok: false, error, ...extra };
}

type Prepared = {
  row: Database["public"]["Tables"]["agent_configs"]["Row"];
  employee: { id: string; name: string; business_id: string; cartesia_agent_id: string | null; status: AiEmployee["status"] };
  business: { name: string; industry: string | null };
  training: TrainingInput[];
  // What transfers may ring, read for the agent's own business; every compile of it uses these.
  verifiedNumbers: string[];
  // The checked numbers couldn't be read, so verifiedNumbers is empty for now.
  numbersUnread: boolean;
  transfersLive: boolean;
  // How the business's agents say words; empty when they couldn't be read, as pronunciationsUnread says.
  pronunciations: Pronunciation[];
  pronunciationsUnread: boolean;
  draft: AgentConfig;
  compiled: CompileResult;
};

export type StudioAgentRow = Pick<Prepared, "row" | "employee">;

/**
 * A Studio employee's config row and employee, checked the way every publish checks them, without
 * compiling anything: what a live call needs, since it runs the version already compiled.
 */
export async function readStudioAgent(supabase: AdminClient, employeeId: string): Promise<StudioAgentRow | { error: string }> {
  if (!UUID.test(employeeId)) return { error: "That is not an AI employee id." };

  // Read together: neither depends on the other, and a live call waits on both.
  const [{ data: row, error: rowError }, { data: employee }] = await Promise.all([
    supabase.from("agent_configs").select("*").eq("ai_employee_id", employeeId).maybeSingle(),
    supabase.from("ai_employees").select("id, name, business_id, cartesia_agent_id, status").eq("id", employeeId).maybeSingle(),
  ]);
  if (rowError) return { error: `Couldn't read the agent's settings: ${rowError.message}` };
  if (!row) return { error: "This AI employee isn't a Studio agent." };
  if (!row.owned_by_platform) return { error: "This agent's provider config isn't managed by the platform." };
  if (!employee || employee.business_id !== row.business_id) return { error: "The AI employee wasn't found." };
  // The Studio config names the agent it publishes to. An employee linked elsewhere was brought
  // in with no agent we could read (adopt.ts), so its first publish creates one and relinks it.
  if (employee.cartesia_agent_id && row.provider_agent_id && employee.cartesia_agent_id !== row.provider_agent_id) {
    return { error: "This agent is linked to a different voice agent than the Studio expects, so publishing is blocked to keep its calls safe." };
  }
  return { row, employee: { ...employee, business_id: row.business_id } };
}

/**
 * Reads a Studio employee's draft, business and training, and compiles them, without writing
 * anything. `draft` replaces the saved draft, for trying unsaved edits before they're saved.
 */
export async function prepareAgent(supabase: AdminClient, employeeId: string, draft?: unknown): Promise<Prepared | { error: string }> {
  const agent = await readStudioAgent(supabase, employeeId);
  if ("error" in agent) return agent;
  const { row, employee } = agent;

  const [{ data: business }, training, verifiedNumbers, pronunciations] = await Promise.all([
    supabase.from("businesses").select("name, industry").eq("id", row.business_id).maybeSingle(),
    supabase
      .from("training_items")
      .select("id, ai_employee_id, kind, category, content, is_core, position, status")
      .eq("business_id", row.business_id)
      .eq("status", "active")
      .or(`ai_employee_id.is.null,ai_employee_id.eq.${employeeId}`)
      // The same order every time, so the same training compiles to the same prompt.
      .order("position", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    listVerifiedNumbers(supabase, row.business_id),
    listPronunciations(supabase, row.business_id),
  ]);
  if (!business) return { error: "The business wasn't found." };
  if (training.error) return { error: `Couldn't read the agent's training: ${training.error.message}` };

  const config = sanitizeAgentConfig(draft ?? row.draft);
  const items = training.data ?? [];
  const live = transfersLive();
  const numbers = verifiedNumbers ?? [];
  const words = (pronunciations ?? []).map(({ word, sayAs }) => ({ word, sayAs }));
  const compiled = compileAgent({ config, business, training: items, verifiedNumbers: numbers, transfersLive: live, pronunciations: words });
  return {
    row,
    employee,
    business,
    training: items,
    verifiedNumbers: numbers,
    numbersUnread: verifiedNumbers === null,
    transfersLive: live,
    pronunciations: words,
    pronunciationsUnread: pronunciations === null,
    draft: config,
    compiled,
  };
}

/** The compiled config naming the dictionary of how the business's words are said, or none. */
export function withDictionary(config: CompiledAgentConfig, dictionaryId: string | null): CompiledAgentConfig {
  return { ...config, audio: { ...config.audio, output: { ...config.audio.output, pronunciation_dictionary_id: dictionaryId } } };
}

/** The voice the agent was last published with, which stays usable whoever it belongs to (voice-access.ts). */
export function publishedVoiceId(row: { published: unknown }): string | null {
  return row.published ? sanitizeAgentConfig(row.published).voice.voiceId : null;
}

/**
 * The compiled config with what the platform adds to every agent: the knowledge base below the
 * prompt (the knowledge sync keeps it current between publishes), and its tools. An agent keeps
 * the tools it already has; only the platform's send_whatsapp and business_knowledge are
 * switched on or off here, as the knowledge sync does.
 */
export async function withKnowledgeAndTools(
  supabase: AdminClient,
  provider: StudioProvider,
  employee: { id: string; business_id: string },
  agentId: string | null,
  config: CompiledAgentConfig,
  // The actions being published: they decide WhatsApp during calls and the visit read-back.
  actions: AgentConfig["actions"] = DEFAULT_AGENT_CONFIG.actions
): Promise<CompiledAgentConfig> {
  const whatsappDuringCall = whatsappDuringCallOn(actions);
  let knowledge: { text: string | null; lookup: boolean };
  try {
    knowledge = await currentKnowledge(supabase, employee, { whatsappDuringCall, calendarVisits: visitsFromAnalysis(actions) });
  } catch (err) {
    throw new Error(`Couldn't read the knowledge base, so nothing was published: ${(err as Error).message}`);
  }

  let current: string[] = [];
  if (agentId) {
    const ids = toolIds((await provider.getAgent(agentId)).config.tools);
    // Writing a list without knowing the old one could take tools off a working agent.
    if (!ids) throw new Error("Cartesia sent the agent without its list of tools, so nothing was published.");
    current = ids;
  }
  const whatsapp = whatsAppToolId();
  const lookup = knowledgeToolId();
  // If the WhatsApp setup can't be read, the tool stays as it is.
  const wantWhatsApp = whatsapp ? await wantsWhatsAppTool(supabase, employee, whatsappDuringCall).catch(() => current.includes(whatsapp)) : false;
  const tools = new Set([...config.tools.map((t) => t.id), ...current.filter((id) => id !== whatsapp && id !== lookup)]);
  if (whatsapp && wantWhatsApp) tools.add(whatsapp);
  // Documents that didn't fit in the prompt are looked up during the call.
  if (lookup && knowledge.lookup) tools.add(lookup);

  return { ...config, instructions: mergeKnowledgeSection(config.instructions, knowledge.text), tools: [...tools].map((id) => ({ id })) };
}

/**
 * Whether the live agent still runs what was last published: its prompt above the knowledge
 * section, opening line, voice and language (drift.ts). When something else changed them,
 * publishing again puts the Studio's version back instead of answering that nothing changed.
 * Unreadable counts as a match, as it did before this check.
 */
export async function liveMatches(provider: StudioProvider, agentId: string, config: CompiledAgentConfig): Promise<boolean> {
  try {
    return liveDifferences((await provider.getAgent(agentId)).config, config).length === 0;
  } catch {
    return true;
  }
}

export async function publishAgent(
  supabase: AdminClient,
  employeeId: string,
  options: { userId: string | null; note?: string; force?: boolean; provider?: StudioProvider } = { userId: null }
): Promise<PublishResult> {
  const prepared = await prepareAgent(supabase, employeeId);
  if ("error" in prepared) return fail(prepared.error);
  const { row, employee, business, training, draft, compiled } = prepared;
  // Publishing without them would take every transfer off the live agent.
  if (prepared.numbersUnread && prepared.transfersLive && draft.actions.transfer.enabled && draft.actions.transfer.rules.length) {
    return fail("Couldn't read your checked transfer numbers just now, so nothing was published. Try again in a moment.");
  }
  // Publishing without them would take the business's words off the live agent.
  if (prepared.pronunciationsUnread) return fail("Couldn't read how your words are said just now, so nothing was published. Try again in a moment.");
  if (compiled.errors.length) return fail("The agent isn't ready to publish.", { errors: compiled.errors, warnings: compiled.warnings });
  const voice = await voiceAllowed(supabase, row.business_id, draft.voice.voiceId, { already: publishedVoiceId(row) });
  if (!voice.ok) return fail(voiceProblem(voice), { warnings: compiled.warnings });
  // Going live for the first time needs a number to call from: one of the business's own, or the
  // platform's where an admin allowed it (/admin). Agents already live keep publishing changes.
  if (!row.published_at && !(await hasCallingNumber(supabase, row.business_id, employeeId))) {
    return fail(NO_NUMBER_TO_GO_LIVE, { warnings: compiled.warnings });
  }

  const warnings = [...compiled.warnings];
  const provider = options.provider ?? cartesiaStudioProvider(supabase);
  const unchanged = row.published_hash === compiled.hash && row.published_revision === row.draft_revision;
  const previous = await liveVersion(supabase, employeeId);
  if (row.provider_agent_id && unchanged && !options.force && (await liveMatches(provider, row.provider_agent_id, compiled.config))) {
    await clearDrift(supabase, employeeId);
    return { ok: true, agentId: row.provider_agent_id, versionId: row.provider_version_id, version: previous?.number ?? null, created: false, unchanged: true, warnings };
  }

  // The same version again (put back after a change made outside the platform) keeps its number.
  const again = unchanged && previous !== null && previous.snapshot.hash === compiled.hash;
  const number = again ? previous.number : await nextVersionNumber(supabase, employeeId);
  const before = previous
    ? { config: previous.snapshot.config, training: previous.snapshot.training }
    : row.published
      ? { config: sanitizeAgentConfig(row.published), training: null }
      : null;
  const summary = again
    ? "Put back after a change outside the platform"
    : changeSummary(before, { config: draft, training }, { before: previous?.snapshot.compiled.system_tools, after: compiled.config.system_tools });

  let dictionaryId: string | null;
  try {
    dictionaryId = await pronunciationDictionary(supabase, row.business_id, prepared.pronunciations);
  } catch (err) {
    return fail(`${(err as Error).message}. Nothing was published; try again in a moment.`, { warnings });
  }

  const webhookId = await platformWebhookId().catch(() => null);
  const existingId = row.provider_agent_id;
  const versionNote = versionDescription(number, options.note ? `${summary} (${options.note})` : summary);
  // What went live, recorded. The knowledge sync reads the published switches, so for an agent it
  // shares this is written before the lease ends.
  const record = async (live: ProviderAgent) => {
    const { error } = await supabase
      .from("agent_configs")
      .update({
        published: draft,
        published_revision: row.draft_revision,
        published_at: new Date().toISOString(),
        provider_version_id: live.version.id,
        published_hash: compiled.hash,
        updated_by: options.userId,
      })
      .eq("ai_employee_id", employeeId);
    return error;
  };
  let agent: ProviderAgent;
  let saveError: { message: string } | null;
  try {
    if (existingId) {
      // The knowledge sync writes this agent's prompt and tools too, possibly from another server.
      ({ agent, saveError } = await withAgentLease(supabase, existingId, async () => {
        const config = withDictionary(await withKnowledgeAndTools(supabase, provider, employee, existingId, compiled.config, draft.actions), dictionaryId);
        let updated: ProviderAgent;
        try {
          updated = await provider.updateAgent(existingId, config, versionNote, webhookId);
        } catch (err) {
          // Cartesia refuses a named version when nothing it holds changes, as when the edit was
          // to a rule that compiles off. The draft is still published, with no new version.
          if (!(err instanceof CartesiaStudioError && err.status === 400 && /version_description/i.test(err.message))) throw err;
          updated = await provider.updateAgent(existingId, config, null, webhookId);
        }
        return { agent: updated, saveError: await record(updated) };
      }));
    } else {
      agent = await provider.createAgent({
        name: `${business.name} · ${employee.name}`,
        description: `Studio agent for ${business.name}. Edit it on the platform: changes made in Cartesia are replaced on the next publish.`,
        config: withDictionary(await withKnowledgeAndTools(supabase, provider, employee, null, compiled.config, draft.actions), dictionaryId),
        webhookId,
        claim: async (agentId) => {
          // Only the first publish claims the row, so two at once can't both create an agent.
          const { data, error } = await supabase
            .from("agent_configs")
            .update({ provider_agent_id: agentId })
            .eq("ai_employee_id", employeeId)
            .is("provider_agent_id", null)
            .select("ai_employee_id");
          if (error) throw new Error(`Couldn't record the new agent: ${error.message}`);
          if (!data?.length) throw new Error("Another publish created this agent's Cartesia agent first. Publish again.");
        },
      });
      saveError = await record(agent);
    }
  } catch (err) {
    return fail((err as Error).message, { warnings });
  }

  if (!webhookId) {
    const linked = await connectAgentToPlatform(agent.id);
    if (!linked.ok) warnings.push({ code: "webhook", message: `Calls will happen, but their results won't reach the platform: ${linked.error}` });
  }

  if (saveError) return fail(`The agent went live on Cartesia, but recording it failed (${saveError.message}). Publish again.`, { warnings });
  await clearDrift(supabase, employeeId);

  // The first publish links the agent and takes it live; a paused agent stays paused.
  const goesLive = employee.status === "draft" || employee.status === "testing";
  if (employee.cartesia_agent_id !== agent.id || goesLive) {
    const { error: linkError } = await supabase
      .from("ai_employees")
      .update({ cartesia_agent_id: agent.id, ...(goesLive ? { status: "live" as const } : {}) })
      .eq("id", employeeId);
    if (linkError) return fail(`The agent was published, but linking it to the AI employee failed (${linkError.message}). Publish again.`, { warnings });
  }

  // A version is kept when callers get something new: a new compile, or new knowledge or tools.
  const changedOnProvider = agent.version.id !== row.provider_version_id;
  let version = previous?.number ?? null;
  if (again) version = number;
  else if (changedOnProvider || previous?.snapshot.hash !== compiled.hash) {
    const kept = await recordVersion(supabase, {
      employeeId,
      userId: options.userId,
      number,
      snapshot: {
        config: draft,
        training,
        compiled: compiled.config,
        hash: compiled.hash,
        draftRevision: row.draft_revision,
        summary,
        providerAgentId: agent.id,
        providerVersionId: agent.version.id,
      },
    });
    if ("error" in kept) warnings.push({ code: "version", message: `Published, but it couldn't be kept in the version history: ${kept.error}` });
    else version = kept.number;
  }

  return { ok: true, agentId: agent.id, versionId: agent.version.id, version, created: !row.provider_agent_id, unchanged: false, warnings };
}
