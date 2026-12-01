/**
 * Saving what an agent finds out on calls (its capture fields), from the business page or the
 * Studio's Outcomes tab. Each sends the fields it opened with, so neither quietly undoes a change
 * the other made. A save reaches calls without a publish: the after-call analysis reads the fields
 * fresh, and the agent's synced knowledge section is rewritten with the new briefing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";

import { agentSyncEnabled, syncAgentKnowledge } from "@/lib/cartesia/agent-knowledge";
import type { Database } from "@/lib/database.types";
import { MAX_CAPTURE_FIELDS, sanitizeCaptureFields, type CaptureField } from "@/lib/voice/capture-fields";

type AdminClient = SupabaseClient<Database>;

export type SaveCaptureResult =
  | {
      ok: true;
      fields: CaptureField[];
      // Whether this server writes the agent's briefing (the live site); elsewhere only the
      // after-call reading changes.
      applied: boolean;
      unchanged: boolean;
    }
  | { ok: false; error: string; status: number };

const STALE = "These were changed somewhere else since you opened them. Reload to see the latest, then make your change again.";

function same(a: CaptureField[], b: CaptureField[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Saves `body.fields` when the stored fields still match `body.previous`. Callers check the user
 * may manage the employee's business. `schedule` runs the agent's sync after the response.
 */
export async function saveCaptureFields(
  supabase: AdminClient,
  employeeId: string,
  body: unknown,
  schedule: (task: () => Promise<unknown>) => void = after
): Promise<SaveCaptureResult> {
  const input = (body ?? {}) as { fields?: unknown; previous?: unknown };
  if (!Array.isArray(input.fields) || input.fields.length > MAX_CAPTURE_FIELDS) {
    return { ok: false, error: `Send up to ${MAX_CAPTURE_FIELDS} fields.`, status: 400 };
  }
  // A page opened before the fields could be compared can't say what it started from.
  if (!Array.isArray(input.previous)) return { ok: false, error: "This page is out of date. Reload it and make your change again.", status: 409 };

  const fields = sanitizeCaptureFields(input.fields);
  const { data: row, error: readError } = await supabase.from("ai_employees").select("capture_fields, updated_at").eq("id", employeeId).maybeSingle();
  if (readError || !row) return { ok: false, error: "Could not save.", status: 500 };
  const stored = sanitizeCaptureFields(row.capture_fields);
  if (!same(stored, sanitizeCaptureFields(input.previous))) return { ok: false, error: STALE, status: 409 };

  const applied = agentSyncEnabled();
  if (same(stored, fields)) return { ok: true, fields: stored, applied, unchanged: true };

  // Only over the row as it was read, so a save in between is never written over.
  const { data: saved, error } = await supabase
    .from("ai_employees")
    .update({ capture_fields: fields })
    .eq("id", employeeId)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (error) return { ok: false, error: "Could not save.", status: 500 };
  if (!saved?.length) return { ok: false, error: STALE, status: 409 };

  schedule(async () => {
    const status = await syncAgentKnowledge(supabase, employeeId);
    if (status.state === "failed") console.warn(`[Capture fields] ${employeeId}'s agent wasn't briefed: ${status.reason}`);
  });
  return { ok: true, fields, applied, unchanged: false };
}
