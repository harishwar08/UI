/**
 * Saving what an owner taught an agent (training_items). An item belongs to one agent, or to
 * every agent of the business when shared. Items are archived, never deleted, so a version can
 * put them back. Any change moves the draft revision of each agent it reaches, so the editor
 * shows the agent has changes to publish.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, TrainingItem } from "@/lib/database.types";
import type { TrainingInput } from "@/lib/studio/compile";
import {
  TRAINING_LIMITS,
  capsBroken,
  cleanCategory,
  cleanContent,
  countTraining,
  type TrainingEntry,
  type TrainingKind,
  type TrainingSource,
} from "@/lib/studio/training-list";

type AdminClient = SupabaseClient<Database>;

const COLUMNS = "id, ai_employee_id, kind, category, content, is_core, source, status, position, updated_at";
type Row = Pick<TrainingItem, "id" | "ai_employee_id" | "kind" | "category" | "content" | "is_core" | "source" | "status" | "position" | "updated_at">;

export type TrainingResult = { ok: true; items: TrainingEntry[] } | { ok: false; error: string; status: number };

function toEntry(row: Row): TrainingEntry {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    content: row.content,
    isCore: row.is_core,
    source: row.source,
    shared: row.ai_employee_id === null,
    archived: row.status === "archived",
    position: row.position,
    updatedAt: row.updated_at,
  };
}

async function rows(supabase: AdminClient, businessId: string, employeeId: string): Promise<Row[]> {
  const { data, error } = await supabase
    .from("training_items")
    .select(COLUMNS)
    .eq("business_id", businessId)
    .or(`ai_employee_id.is.null,ai_employee_id.eq.${employeeId}`)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as Row[];
}

/** Everything the agent was taught, its own items and the business's shared ones, archived included. */
export async function listTraining(supabase: AdminClient, businessId: string, employeeId: string): Promise<TrainingEntry[]> {
  return (await rows(supabase, businessId, employeeId)).map(toEntry);
}

/**
 * Moves the draft revision of the agent, or of every Studio agent of the business when a shared
 * item changed, so each shows changes waiting to publish. A draft saved in between is retried.
 */
export async function touchDrafts(supabase: AdminClient, businessId: string, employeeIds: string[] | "all", userId: string | null): Promise<void> {
  let ids = employeeIds;
  if (ids === "all") {
    const { data } = await supabase.from("agent_configs").select("ai_employee_id").eq("business_id", businessId).eq("owned_by_platform", true);
    ids = (data ?? []).map((r) => r.ai_employee_id);
  }
  for (const id of ids) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: row } = await supabase.from("agent_configs").select("draft_revision").eq("ai_employee_id", id).maybeSingle();
      if (!row) break;
      const { data: saved } = await supabase
        .from("agent_configs")
        .update({ draft_revision: row.draft_revision + 1, updated_by: userId })
        .eq("ai_employee_id", id)
        .eq("draft_revision", row.draft_revision)
        .select("ai_employee_id");
      if (saved?.length) break;
    }
  }
}

// `replaces`: a saved item this one supersedes, such as an old price, archived as this is saved.
// `fromCall`: the call and moment an accepted suggestion came from (suggestions.ts).
export type NewTraining = {
  kind: TrainingKind;
  category: string;
  text: string;
  isCore: boolean;
  shared: boolean;
  replaces: string | null;
  fromCall?: { attemptId: string; quote: string };
};

const TAUGHT_BY: TrainingSource[] = ["typed", "voice", "photo"];

/** Reads the items to save from a request body; the source says how the owner taught them. */
export function readNewTraining(body: unknown): { items: NewTraining[]; source: TrainingSource } {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const list = Array.isArray(b.items) ? b.items.slice(0, TRAINING_LIMITS.proposals) : [];
  const items = list
    .map((raw) => {
      const item = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      return {
        kind: item.kind === "rule" ? ("rule" as const) : ("fact" as const),
        category: cleanCategory(item.category),
        text: cleanContent(item.text),
        isCore: item.isCore === true && item.kind !== "rule",
        shared: item.shared === true,
        replaces: typeof item.replaces === "string" ? item.replaces : null,
      };
    })
    .filter((item) => item.text);
  const source = TAUGHT_BY.includes(b.source as TrainingSource) ? (b.source as TrainingSource) : "typed";
  return { items, source };
}

/**
 * Saves reviewed items after the agent's own, archiving the ones they replace; refused whole when
 * they'd take the agent past a cap.
 */
export async function saveTraining(
  supabase: AdminClient,
  input: { businessId: string; employeeId: string; userId: string; source: TrainingSource; items: NewTraining[] }
): Promise<TrainingResult> {
  if (!input.items.length) return { ok: false, error: "There's nothing to save.", status: 400 };
  const current = await rows(supabase, input.businessId, input.employeeId);
  const replaced = current.filter((r) => r.status === "active" && input.items.some((i) => i.replaces === r.id));
  const active = current.filter((r) => r.status === "active").map((r) => ({ kind: r.kind, isCore: r.is_core, content: r.content }));
  const kept = current.filter((r) => r.status === "active" && !replaced.includes(r)).map((r) => ({ kind: r.kind, isCore: r.is_core, content: r.content }));
  const adding = input.items.map((i) => ({ kind: i.kind, isCore: i.isCore, content: i.text }));
  const broken = capsBroken(countTraining(active), countTraining([...kept, ...adding]));
  if (broken.length) return { ok: false, error: broken.join(" "), status: 400 };

  let position = current.reduce((max, r) => Math.max(max, r.position), 0);
  const { error } = await supabase.from("training_items").insert(
    input.items.map((item) => ({
      business_id: input.businessId,
      ai_employee_id: item.shared ? null : input.employeeId,
      kind: item.kind,
      category: item.category,
      content: item.text,
      is_core: item.isCore,
      source: input.source,
      source_call_attempt_id: item.fromCall?.attemptId ?? null,
      source_quote: item.fromCall?.quote ?? null,
      status: "active" as const,
      position: ++position,
      created_by: input.userId,
    }))
  );
  if (error) return { ok: false, error: `Couldn't save: ${error.message}`, status: 500 };
  if (replaced.length) {
    await supabase.from("training_items").update({ status: "archived" }).in("id", replaced.map((r) => r.id)).eq("business_id", input.businessId);
  }
  const reachesOthers = input.items.some((i) => i.shared) || replaced.some((r) => r.ai_employee_id === null);
  await touchDrafts(supabase, input.businessId, reachesOthers ? "all" : [input.employeeId], input.userId);
  return { ok: true, items: await listTraining(supabase, input.businessId, input.employeeId) };
}

export type TrainingPatch = Partial<{ kind: TrainingKind; category: string; content: string; isCore: boolean; archived: boolean; shared: boolean }>;

/** Reads an edit from a request body, keeping only the fields it names. */
export function readTrainingPatch(body: unknown): TrainingPatch {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const patch: TrainingPatch = {};
  if (b.kind === "fact" || b.kind === "rule") patch.kind = b.kind;
  if (typeof b.category === "string") patch.category = cleanCategory(b.category);
  if (typeof b.content === "string") patch.content = cleanContent(b.content);
  if (typeof b.isCore === "boolean") patch.isCore = b.isCore;
  if (typeof b.archived === "boolean") patch.archived = b.archived;
  if (typeof b.shared === "boolean") patch.shared = b.shared;
  return patch;
}

/** Edits, archives, restores or shares one item the agent uses. */
export async function updateTraining(
  supabase: AdminClient,
  input: { businessId: string; employeeId: string; userId: string; itemId: string; patch: TrainingPatch }
): Promise<TrainingResult> {
  const { patch } = input;
  if (patch.content !== undefined && !patch.content) return { ok: false, error: "Write what the agent should know, or archive it instead.", status: 400 };
  const current = await rows(supabase, input.businessId, input.employeeId);
  const item = current.find((r) => r.id === input.itemId);
  if (!item) return { ok: false, error: "That item wasn't found.", status: 404 };

  const kind = patch.kind ?? item.kind;
  const next = {
    kind,
    category: patch.category ?? item.category,
    content: patch.content ?? item.content,
    // Only facts can be core; a rule is always in the prompt anyway.
    is_core: kind === "rule" ? false : (patch.isCore ?? item.is_core),
    status: patch.archived === undefined ? item.status : patch.archived ? ("archived" as const) : ("active" as const),
    ai_employee_id: patch.shared === undefined ? item.ai_employee_id : patch.shared ? null : input.employeeId,
  };

  const others = current.filter((r) => r.status === "active" && r.id !== item.id).map((r) => ({ kind: r.kind, isCore: r.is_core, content: r.content }));
  const counted = (r: { kind: TrainingKind; is_core: boolean; content: string; status: string }) =>
    r.status === "active" ? [{ kind: r.kind, isCore: r.is_core, content: r.content }] : [];
  const broken = capsBroken(countTraining([...others, ...counted(item)]), countTraining([...others, ...counted(next)]));
  if (broken.length) return { ok: false, error: broken.join(" "), status: 400 };

  const { error } = await supabase.from("training_items").update(next).eq("id", item.id).eq("business_id", input.businessId);
  if (error) return { ok: false, error: `Couldn't save: ${error.message}`, status: 500 };
  const reachesOthers = item.ai_employee_id === null || next.ai_employee_id === null;
  await touchDrafts(supabase, input.businessId, reachesOthers ? "all" : [input.employeeId], input.userId);
  return { ok: true, items: await listTraining(supabase, input.businessId, input.employeeId) };
}

/**
 * Puts the agent's training back to what a version was published with: items added since are
 * archived, archived or edited ones come back as they were, and items saved before versions
 * kept ids are matched by their wording. The agent's own draft revision is the caller's to
 * move; the other agents a shared item reaches are moved here. Returns how many shared items
 * changed, so the owner can be told their other agents changed too.
 */
export async function restoreTraining(
  supabase: AdminClient,
  input: { businessId: string; employeeId: string; userId: string; training: TrainingInput[] }
): Promise<{ changed: number; shared: number }> {
  const current = await rows(supabase, input.businessId, input.employeeId);
  const wanted = input.training.filter((t) => t.status === "active" && t.content.trim());
  const matched = new Map<TrainingInput, Row>();
  const used = new Set<string>();
  for (const t of wanted) {
    const row = t.id ? current.find((r) => r.id === t.id) : undefined;
    if (row && !used.has(row.id)) {
      matched.set(t, row);
      used.add(row.id);
    }
  }
  for (const t of wanted) {
    if (matched.has(t)) continue;
    const row = current.find((r) => !used.has(r.id) && r.kind === t.kind && r.content === t.content);
    if (row) {
      matched.set(t, row);
      used.add(row.id);
    }
  }

  let changed = 0;
  let shared = 0;
  const note = (row: { ai_employee_id: string | null }) => {
    changed++;
    if (row.ai_employee_id === null) shared++;
  };

  for (const row of current) {
    if (row.status !== "active" || used.has(row.id)) continue;
    await supabase.from("training_items").update({ status: "archived" }).eq("id", row.id);
    note(row);
  }
  for (const t of wanted) {
    const row = matched.get(t);
    const scope = t.ai_employee_id === undefined ? (row?.ai_employee_id ?? input.employeeId) : t.ai_employee_id;
    const values = {
      kind: t.kind,
      content: t.content,
      is_core: t.is_core,
      position: t.position,
      status: "active" as const,
      ai_employee_id: scope,
      ...(t.category ? { category: t.category } : {}),
    };
    if (!row) {
      await supabase.from("training_items").insert({
        business_id: input.businessId,
        ...values,
        category: t.category ?? "general",
        source: "typed",
        created_by: input.userId,
      });
      note(values);
      continue;
    }
    const same =
      row.status === "active" &&
      row.kind === values.kind &&
      row.content === values.content &&
      row.is_core === values.is_core &&
      row.position === values.position &&
      row.ai_employee_id === values.ai_employee_id &&
      (!t.category || row.category === t.category);
    if (same) continue;
    await supabase.from("training_items").update(values).eq("id", row.id);
    note(row.ai_employee_id === null || values.ai_employee_id === null ? { ai_employee_id: null } : row);
  }

  if (shared) {
    const { data } = await supabase.from("agent_configs").select("ai_employee_id").eq("business_id", input.businessId).eq("owned_by_platform", true);
    const others = (data ?? []).map((r) => r.ai_employee_id).filter((id) => id !== input.employeeId);
    await touchDrafts(supabase, input.businessId, others, input.userId);
  }
  return { changed, shared };
}
