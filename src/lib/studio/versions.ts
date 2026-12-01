/**
 * Published versions of a Studio agent. Each publish that changes what callers hear keeps a full
 * snapshot in ai_versions: the config, the training it was compiled with and the compiled output,
 * with a line saying what changed. The Versions tab lists the last ten. Restoring one copies its
 * config into the draft and puts its training back, and the owner publishes it like any other edit.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { sanitizeAgentConfig, type AgentConfig } from "@/lib/studio/agent-config";
import type { TrainingInput } from "@/lib/studio/compile";
import type { CompiledAgentConfig, CompiledSystemTools } from "@/lib/studio/providers/types";
import { AGENT_BEHAVIOUR, CALL_FLOW, scriptChanges } from "@/lib/studio/script-diff";
import { restoreTraining } from "@/lib/studio/training";

type AdminClient = SupabaseClient<Database>;

export const VERSIONS_SHOWN = 10;

/** What ai_versions.configuration holds for a Studio publish. */
export type VersionSnapshot = {
  config: AgentConfig;
  training: TrainingInput[];
  // Before the knowledge section and tools a publish adds; they change between publishes.
  compiled: CompiledAgentConfig;
  hash: string;
  draftRevision: number;
  summary: string;
  providerAgentId: string;
  providerVersionId: string;
};

export type VersionItem = { id: string; number: number; publishedAt: string; by: string | null; summary: string; live: boolean };

type Published = { config: AgentConfig; training: TrainingInput[] | null };

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function changed(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/** Facts or rules added and removed between two sets of training, by their wording. */
function trainingChanges(before: TrainingInput[], after: TrainingInput[]): string[] {
  const parts: string[] = [];
  for (const kind of ["fact", "rule"] as const) {
    const was = new Set(before.filter((t) => t.kind === kind).map((t) => t.content.trim()));
    const now = new Set(after.filter((t) => t.kind === kind).map((t) => t.content.trim()));
    const added = [...now].filter((c) => !was.has(c)).length;
    const removed = [...was].filter((c) => !now.has(c)).length;
    if (added) parts.push(`taught ${count(added, kind)}`);
    if (removed) parts.push(`removed ${count(removed, kind)}`);
  }
  return parts;
}

/** What changed in what the agent can do on a call: "hang-up off", "transfers changed". */
function actionChanges(b: AgentConfig["actions"], a: AgentConfig["actions"]): string[] {
  const parts: string[] = [];
  const onOff = (was: boolean, now: boolean, what: string) => {
    if (was !== now) parts.push(`${what} ${now ? "on" : "off"}`);
  };
  onOff(b.enabled, a.enabled, "actions");
  onOff(b.endCall, a.endCall, "hang-up");
  if (b.transfer.enabled !== a.transfer.enabled) onOff(b.transfer.enabled, a.transfer.enabled, "transfer");
  else if (changed(b.transfer.rules, a.transfer.rules)) parts.push("transfers changed");
  if (b.voicemail.enabled !== a.voicemail.enabled) onOff(b.voicemail.enabled, a.voicemail.enabled, "voicemail");
  else if (b.voicemail.message !== a.voicemail.message) parts.push("voicemail message");
  onOff(b.wait, a.wait, "waiting");
  onOff(b.keypad, a.keypad, "keypad");
  onOff(b.whatsappDuringCall, a.whatsappDuringCall, "WhatsApp during calls");
  onOff(b.calendarVisits, a.calendarVisits, "calendar visits");
  return parts;
}

/**
 * What a publish changes, in a few words: "new opening line, added 2 steps, new voice". It names
 * areas rather than repeating the edits, since it goes in a list and to the voice provider.
 * `tools` are the compiled system tools before and after, for a change that comes from outside
 * the draft, such as a transfer number being checked.
 */
export function changeSummary(before: Published | null, after: Published, tools?: { before?: CompiledSystemTools; after: CompiledSystemTools }): string {
  if (!before) return "First version";
  const [b, a] = [before.config, after.config];
  const parts: string[] = [];

  if (b.identity.name !== a.identity.name) parts.push(`renamed to ${a.identity.name}`);
  if (b.identity.role !== a.identity.role || b.identity.about !== a.identity.about) parts.push("new description");
  if (changed(b.languages, a.languages)) parts.push("languages");

  const script = scriptChanges(b.script, a.script);
  const opening = script.find((c) => c.what === "Opening line");
  if (opening) parts.push(opening.kind === "removed" ? "no opening line" : "new opening line");
  if (b.script.welcomeMode !== a.script.welcomeMode) {
    parts.push({ say: "opening line said as written", instruct: "opening in its own words", skip: "opening line skipped" }[a.script.welcomeMode]);
  }
  const tally = (kind: "added" | "removed" | "changed", prefix: string) => script.filter((c) => c.kind === kind && c.what.startsWith(prefix)).length;
  if (script.some((c) => c.what === AGENT_BEHAVIOUR)) parts.push("agent behaviour");
  if (script.some((c) => c.what === CALL_FLOW)) parts.push("call flow");
  const questions = { added: tally("added", "Question"), removed: tally("removed", "Question"), edited: tally("changed", "Question") };
  if (questions.added) parts.push(`added ${count(questions.added, "question")}`);
  if (questions.removed) parts.push(`removed ${count(questions.removed, "question")}`);
  if (questions.edited) parts.push(`edited ${count(questions.edited, "answer")}`);
  if (script.some((c) => c.what.startsWith("End rule") || c.what.startsWith("Built-in end rule"))) parts.push("end rules");
  if (b.script.strictness !== a.script.strictness) parts.push(`script strictness ${b.script.strictness} to ${a.script.strictness}`);

  if (b.voice.voiceId !== a.voice.voiceId) parts.push("new voice");
  else if (b.voice.speed !== a.voice.speed || b.voice.volume !== a.voice.volume) parts.push("voice speed or volume");
  if (changed(b.voice.background, a.voice.background)) parts.push("background sound");
  if (changed(b.behaviour, a.behaviour)) parts.push("call settings");
  parts.push(...actionChanges(b.actions, a.actions));
  if (tools?.before && changed(tools.before.transfer_to_number, tools.after.transfer_to_number) && !parts.some((p) => p.startsWith("transfer"))) {
    parts.push("transfers updated");
  }
  if (before.training && after.training) parts.push(...trainingChanges(before.training, after.training));

  return parts.length ? parts.join(", ") : "No changes to the script";
}

/** The note the voice provider keeps with the version, so its history reads like ours. */
export function versionDescription(number: number, summary: string): string {
  return `Studio v${number}: ${summary}`.slice(0, 500);
}

/** A stored snapshot, or null when the row isn't one a Studio publish wrote. */
export function readSnapshot(value: Json | unknown): VersionSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const compiled = v.compiled as CompiledAgentConfig | undefined;
  if (!v.config || typeof compiled?.instructions !== "string" || typeof v.hash !== "string") return null;
  return {
    config: sanitizeAgentConfig(v.config),
    training: Array.isArray(v.training) ? (v.training as TrainingInput[]) : [],
    compiled,
    hash: v.hash,
    draftRevision: typeof v.draftRevision === "number" ? v.draftRevision : 0,
    summary: typeof v.summary === "string" ? v.summary : "",
    providerAgentId: typeof v.providerAgentId === "string" ? v.providerAgentId : "",
    providerVersionId: typeof v.providerVersionId === "string" ? v.providerVersionId : "",
  };
}

export async function nextVersionNumber(supabase: AdminClient, employeeId: string): Promise<number> {
  const { data } = await supabase
    .from("ai_versions")
    .select("version_number")
    .eq("ai_employee_id", employeeId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.version_number ?? 0) + 1;
}

/** The version callers hear now, as the last publish recorded it; null for an agent published before versions were kept. */
export async function liveVersion(supabase: AdminClient, employeeId: string): Promise<{ id: string; number: number; snapshot: VersionSnapshot } | null> {
  const { data: employee } = await supabase.from("ai_employees").select("current_version_id").eq("id", employeeId).maybeSingle();
  if (!employee?.current_version_id) return null;
  const { data: row } = await supabase
    .from("ai_versions")
    .select("id, version_number, configuration")
    .eq("id", employee.current_version_id)
    .eq("ai_employee_id", employeeId)
    .maybeSingle();
  const snapshot = row ? readSnapshot(row.configuration) : null;
  return row && snapshot ? { id: row.id, number: row.version_number, snapshot } : null;
}

/**
 * Keeps a published version and makes it the one callers hear. If another publish took the
 * number in the meantime, it takes the next one.
 */
export async function recordVersion(
  supabase: AdminClient,
  input: { employeeId: string; userId: string | null; number: number; snapshot: VersionSnapshot; now?: Date }
): Promise<{ id: string; number: number } | { error: string }> {
  const at = (input.now ?? new Date()).toISOString();
  let number = input.number;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from("ai_versions")
      .insert({
        ai_employee_id: input.employeeId,
        version_number: number,
        configuration: input.snapshot as unknown as Json,
        status: "live",
        created_by: input.userId,
        deployed_at: at,
      })
      .select("id")
      .single();
    if (data) {
      await supabase.from("ai_versions").update({ status: "archived" }).eq("ai_employee_id", input.employeeId).eq("status", "live").neq("id", data.id);
      const { error: linkError } = await supabase.from("ai_employees").update({ current_version_id: data.id }).eq("id", input.employeeId);
      if (linkError) return { error: linkError.message };
      return { id: data.id, number };
    }
    if (error?.code !== "23505") return { error: error?.message ?? "nothing was saved" };
    number = await nextVersionNumber(supabase, input.employeeId);
  }
  return { error: "other publishes kept taking the version number" };
}

/** The last ten versions, newest first, with who published each. */
export async function listVersions(supabase: AdminClient, employeeId: string, viewerId: string): Promise<VersionItem[]> {
  const [{ data: rows }, { data: employee }] = await Promise.all([
    supabase
      .from("ai_versions")
      // Only the summary: a snapshot carries the whole prompt.
      .select("id, version_number, created_by, created_at, deployed_at, summary:configuration->>summary")
      .eq("ai_employee_id", employeeId)
      .order("version_number", { ascending: false })
      .limit(VERSIONS_SHOWN),
    supabase.from("ai_employees").select("current_version_id").eq("id", employeeId).maybeSingle(),
  ]);
  const authors = [...new Set((rows ?? []).map((r) => r.created_by).filter((id): id is string => !!id && id !== viewerId))];
  const { data: people } = authors.length ? await supabase.from("profiles").select("id, full_name, email").in("id", authors) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name?.trim() || p.email]));
  return (rows ?? []).map((r) => ({
    id: r.id,
    number: r.version_number,
    publishedAt: r.deployed_at ?? r.created_at,
    by: r.created_by === viewerId ? "You" : r.created_by ? (names.get(r.created_by) ?? null) : null,
    summary: typeof r.summary === "string" ? r.summary : "",
    live: r.id === employee?.current_version_id,
  }));
}

// `shared`: how many items shared with the business's other agents changed, as they change too.
type Restored = { ok: true; number: number | null; shared: number } | { ok: false; error: string; status: number };

/**
 * Copies a version's config into the draft and puts back the training it was published with, or
 * does so for the published version when `versionId` is null (Undo). `revision` is the draft the
 * page started from, as for saving. Going back to the version callers hear leaves nothing to
 * publish; any other version is published like an edit.
 */
export async function restoreDraft(
  supabase: AdminClient,
  employeeId: string,
  input: { versionId: string | null; revision: number; userId: string }
): Promise<Restored> {
  const { data: row } = await supabase.from("agent_configs").select("business_id, draft_revision, published").eq("ai_employee_id", employeeId).maybeSingle();
  if (!row) return { ok: false, error: "Not found", status: 404 };
  const conflict: Restored = { ok: false, error: "Someone else saved this agent since you opened it. Reload to see their changes.", status: 409 };
  if (row.draft_revision !== input.revision) return conflict;

  let config: AgentConfig;
  let training: TrainingInput[] | null;
  let live: boolean;
  let number: number | null = null;
  if (input.versionId) {
    const [{ data: version }, { data: employee }] = await Promise.all([
      supabase.from("ai_versions").select("id, version_number, configuration").eq("id", input.versionId).eq("ai_employee_id", employeeId).maybeSingle(),
      supabase.from("ai_employees").select("current_version_id").eq("id", employeeId).maybeSingle(),
    ]);
    const snapshot = version ? readSnapshot(version.configuration) : null;
    if (!version || !snapshot) return { ok: false, error: "That version wasn't found.", status: 404 };
    config = snapshot.config;
    training = snapshot.training;
    live = employee?.current_version_id === version.id;
    number = version.version_number;
  } else {
    if (!row.published) return { ok: false, error: "This agent hasn't been published, so there's nothing to go back to.", status: 409 };
    config = sanitizeAgentConfig(row.published);
    // Agents published before versions were kept have no record of their training to go back to.
    training = (await liveVersion(supabase, employeeId))?.snapshot.training ?? null;
    live = true;
  }

  const revision = row.draft_revision + 1;
  const { data: saved, error } = await supabase
    .from("agent_configs")
    // A publish that kept no version may have saved a draft that compiles the same: going back to
    // the live version puts that one back as published too, so the two never disagree.
    .update({ draft: config, draft_revision: revision, ...(live ? { published_revision: revision, published: config } : {}), updated_by: input.userId })
    .eq("ai_employee_id", employeeId)
    .eq("draft_revision", row.draft_revision)
    .select("ai_employee_id");
  if (error) return { ok: false, error: "Could not restore it.", status: 500 };
  if (!saved?.length) return conflict;
  // As when saving: the agent's Studio name is its name everywhere on the platform.
  await supabase.from("ai_employees").update({ name: config.identity.name }).eq("id", employeeId).neq("name", config.identity.name);
  let shared = 0;
  if (training) {
    try {
      shared = (await restoreTraining(supabase, { businessId: row.business_id, employeeId, userId: input.userId, training })).shared;
    } catch (err) {
      return { ok: false, error: `The script was put back, but its training couldn't be (${(err as Error).message}). Reload the page and check Agent Memory.`, status: 500 };
    }
  }
  return { ok: true, number, shared };
}
