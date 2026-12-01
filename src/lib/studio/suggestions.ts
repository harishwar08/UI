/**
 * What an owner does with what the agent's real calls showed (Phase 9.2 and 9.3): the waiting
 * suggestions, accepted (as edited) into the agent's training or dismissed, and the questions
 * callers asked that the agent couldn't answer. An accepted suggestion becomes an unpublished
 * training item like any other, so callers hear it after a publish.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { groupKnowledgeGaps, type KnowledgeGap } from "@/lib/data/knowledge-gaps";
import type { Database } from "@/lib/database.types";
import { agentsCalls } from "@/lib/studio/agent-calls";
import { MOMENT_LIMITS, requote, type MomentProblem } from "@/lib/studio/moments";
import { saveTraining, type TrainingResult } from "@/lib/studio/training";
import { BLANK, cleanContent, type TrainingKind } from "@/lib/studio/training-list";
import { sanitizeCallDetails } from "@/lib/voice/call-details";

type AdminClient = SupabaseClient<Database>;

export type SuggestionCard = {
  id: string;
  attemptId: string;
  quote: string;
  atSeconds: number | null;
  problem: MomentProblem;
  kind: TrainingKind;
  content: string;
  callAt: string;
  hasRecording: boolean;
};

/**
 * The agent's waiting suggestions, newest first, with whether each call's recording can be
 * played. Quotes read in English letters, older ones made again from the call (moments.ts).
 */
export async function listSuggestions(supabase: AdminClient, businessId: string, employeeId: string): Promise<SuggestionCard[]> {
  const { data, error } = await supabase
    .from("training_suggestions")
    .select("id, call_attempt_id, quote, at_seconds, problem, proposed_kind, proposed_content, created_at")
    .eq("business_id", businessId)
    .eq("ai_employee_id", employeeId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(MOMENT_LIMITS.pending);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.call_attempt_id))];
  const { data: calls } = ids.length
    ? await supabase.from("call_attempts").select("id, created_at, call_details, transcript").eq("business_id", businessId).in("id", ids)
    : { data: [] };
  const byId = new Map((calls ?? []).map((c) => [c.id, c]));
  return rows.map((r) => {
    const call = byId.get(r.call_attempt_id);
    return {
      id: r.id,
      attemptId: r.call_attempt_id,
      quote: requote(r.quote, call?.transcript ?? null, r.at_seconds),
      atSeconds: r.at_seconds,
      problem: r.problem,
      kind: r.proposed_kind,
      content: r.proposed_content,
      callAt: call?.created_at ?? r.created_at,
      hasRecording: sanitizeCallDetails(call?.call_details)?.hasRecording === true,
    };
  });
}

type Owner = { businessId: string; employeeId: string; userId: string };
const HANDLED = "This suggestion was already dealt with. Reload to see the latest.";

/**
 * Accepts a suggestion as the owner edited it: it becomes one of the agent's own training items,
 * linked to the call it came from. Claimed first, so two clicks never save it twice; given back
 * when the item can't be saved, such as over a cap.
 */
export async function acceptSuggestion(supabase: AdminClient, owner: Owner, suggestionId: string, edit: { kind: unknown; text: unknown }): Promise<TrainingResult> {
  const text = cleanContent(edit.text);
  if (!text) return { ok: false, error: "Write the fact or rule first.", status: 400 };
  if (BLANK.test(text)) return { ok: false, error: "Fill in the part in square brackets first.", status: 400 };
  const kind: TrainingKind = edit.kind === "rule" ? "rule" : "fact";

  const { data: claimed, error } = await supabase
    .from("training_suggestions")
    .update({ status: "accepted", resolved_by: owner.userId, resolved_at: new Date().toISOString() })
    .eq("id", suggestionId)
    .eq("business_id", owner.businessId)
    .eq("ai_employee_id", owner.employeeId)
    .eq("status", "pending")
    .select("id, call_attempt_id, quote");
  if (error) return { ok: false, error: `Couldn't save: ${error.message}`, status: 500 };
  const suggestion = claimed?.[0];
  if (!suggestion) return { ok: false, error: HANDLED, status: 409 };

  const giveBack = () =>
    supabase.from("training_suggestions").update({ status: "pending", resolved_by: null, resolved_at: null }).eq("id", suggestion.id);
  const saved = await saveTraining(supabase, {
    businessId: owner.businessId,
    employeeId: owner.employeeId,
    userId: owner.userId,
    source: "call",
    items: [{ kind, category: "general", text, isCore: false, shared: false, replaces: null, fromCall: { attemptId: suggestion.call_attempt_id, quote: suggestion.quote } }],
  }).catch((err: Error): TrainingResult => ({ ok: false, error: `Couldn't save: ${err.message}`, status: 500 }));
  if (!saved.ok) {
    await giveBack();
    return saved;
  }
  // The item just saved: the newest from a call with these words.
  const item = saved.items.filter((i) => i.source === "call" && i.content === text).sort((a, b) => b.position - a.position)[0];
  if (item) await supabase.from("training_suggestions").update({ training_item_id: item.id }).eq("id", suggestion.id);
  return saved;
}

/** Dismisses a waiting suggestion. One already dismissed stays so; one accepted can't be. */
export async function dismissSuggestion(supabase: AdminClient, owner: Owner, suggestionId: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const { data, error } = await supabase
    .from("training_suggestions")
    .update({ status: "dismissed", resolved_by: owner.userId, resolved_at: new Date().toISOString() })
    .eq("id", suggestionId)
    .eq("business_id", owner.businessId)
    .eq("ai_employee_id", owner.employeeId)
    .eq("status", "pending")
    .select("id");
  if (error) return { ok: false, error: `Couldn't dismiss: ${error.message}`, status: 500 };
  if (data?.length) return { ok: true };
  const { data: row } = await supabase
    .from("training_suggestions")
    .select("status")
    .eq("id", suggestionId)
    .eq("business_id", owner.businessId)
    .eq("ai_employee_id", owner.employeeId)
    .maybeSingle();
  return row?.status === "dismissed" ? { ok: true } : { ok: false, error: HANDLED, status: 409 };
}

export const GAP_LIMITS = { days: 30, calls: 500, shown: 10 } as const;

/**
 * The questions callers asked this agent in the last 30 days that it couldn't answer, the most
 * asked first (agent-calls.ts decides which calls were the agent's).
 */
export async function agentKnowledgeGaps(supabase: AdminClient, businessId: string, employeeId: string, now = new Date()): Promise<KnowledgeGap[]> {
  const since = new Date(now.getTime() - GAP_LIMITS.days * 86_400_000).toISOString();
  const { data: attempts, error } = await supabase
    .from("call_attempts")
    .select("lead_id, unanswered_questions, created_at")
    .eq("business_id", businessId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(GAP_LIMITS.calls);
  if (error) throw new Error(error.message);
  const asked = (attempts ?? []).filter((a) => a.unanswered_questions?.length);
  return groupKnowledgeGaps(await agentsCalls(supabase, businessId, employeeId, asked)).slice(0, GAP_LIMITS.shown);
}
