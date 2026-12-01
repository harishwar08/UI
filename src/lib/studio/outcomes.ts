/**
 * What the Studio's Outcomes tab shows: what the agent finds out on calls (its capture fields),
 * and where call results go (the business's delivery targets, with their latest deliveries).
 * The fields are the employee's own and take effect without a publish (save-capture-fields.ts);
 * the targets belong to the business, as on the Settings page.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { agentSyncEnabled } from "@/lib/cartesia/agent-knowledge";
import type { Database, Delivery, DeliveryTarget } from "@/lib/database.types";
import { sanitizeCaptureFields, type CaptureField } from "@/lib/voice/capture-fields";

type AdminClient = SupabaseClient<Database>;

export const RECENT_DELIVERIES = 20;

export type RecentDelivery = Pick<Delivery, "id" | "status" | "response_code" | "error" | "created_at"> & {
  target: Pick<DeliveryTarget, "kind" | "destination"> | null;
  leadName: string | null;
};

export type Outcomes = {
  fields: CaptureField[];
  applied: boolean;
  targets: DeliveryTarget[];
  deliveries: RecentDelivery[];
};

/** The tab's data. Null when the employee's fields can't be read. */
export async function loadOutcomes(supabase: AdminClient, employeeId: string, businessId: string): Promise<Outcomes | null> {
  const [{ data: employee, error }, { data: targets }, { data: deliveries }] = await Promise.all([
    supabase.from("ai_employees").select("capture_fields").eq("id", employeeId).maybeSingle(),
    supabase.from("delivery_targets").select("*").eq("business_id", businessId).order("created_at"),
    supabase
      .from("deliveries")
      .select("id, target_id, call_attempt_id, status, response_code, error, created_at")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(RECENT_DELIVERIES),
  ]);
  if (error || !employee) return null;

  const sent = deliveries ?? [];
  // Whose call each delivery carried, for the list.
  const attemptIds = [...new Set(sent.map((d) => d.call_attempt_id))];
  const { data: attempts } = attemptIds.length ? await supabase.from("call_attempts").select("id, lead_id").in("id", attemptIds) : { data: [] };
  const leadIds = [...new Set((attempts ?? []).map((a) => a.lead_id))];
  const { data: leads } = leadIds.length ? await supabase.from("leads").select("id, name").in("id", leadIds) : { data: [] };
  const leadOf = new Map((attempts ?? []).map((a) => [a.id, a.lead_id]));
  const nameOf = new Map((leads ?? []).map((l) => [l.id, l.name]));
  const targetOf = new Map(((targets ?? []) as DeliveryTarget[]).map((t) => [t.id, t]));

  return {
    fields: sanitizeCaptureFields(employee.capture_fields),
    applied: agentSyncEnabled(),
    targets: (targets ?? []) as DeliveryTarget[],
    deliveries: sent.map((d) => {
      const target = targetOf.get(d.target_id);
      const lead = leadOf.get(d.call_attempt_id);
      return {
        id: d.id,
        status: d.status,
        response_code: d.response_code,
        error: d.error,
        created_at: d.created_at,
        target: target ? { kind: target.kind, destination: target.destination } : null,
        leadName: (lead && nameOf.get(lead)) || null,
      };
    }),
  };
}
