/**
 * Calls across every account for the admin portal: lead and campaign calls (call_attempts) with
 * their business, lead and outcome, plus test calls and recent failures. Transcripts come along
 * so the admin can read a call without leaving the page.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { CallTranscriptTurn, Database } from "@/lib/database.types";
import { minutesAgo } from "@/lib/admin/time";

type AdminClient = SupabaseClient<Database>;

export type AdminCall = {
  id: string;
  businessId: string;
  businessName: string;
  leadName: string | null;
  leadPhone: string | null;
  status: string;
  outcome: string | null;
  sentiment: string | null;
  durationSeconds: number | null;
  chargePaise: number | null;
  summary: string | null;
  failureReason: string | null;
  transcript: { role: string; text: string }[];
  createdAt: string;
};

export type CallFilter = "all" | "live" | "connected" | "no_answer" | "failed";

/** Masks all but the last four digits: admins see whose call it was without the whole number. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length > 4 ? `•••• ${digits.slice(-4)}` : phone;
}

function transcriptLines(turns: CallTranscriptTurn[] | null): { role: string; text: string }[] {
  return (turns ?? []).filter((t) => t?.en_text?.trim()).map((t) => ({ role: t.role === "agent" ? "Agent" : "Caller", text: t.en_text.trim() }));
}

export async function listCalls(
  supabase: AdminClient,
  options: { businessId?: string; filter?: CallFilter; limit?: number } = {}
): Promise<AdminCall[]> {
  let query = supabase
    .from("call_attempts")
    .select("id, business_id, lead_id, status, outcome, sentiment, duration, charge_paise, summary, failure_reason, transcript, created_at")
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 50);
  if (options.businessId) query = query.eq("business_id", options.businessId);
  const filter = options.filter ?? "all";
  if (filter === "live") query = query.eq("status", "dispatched").gte("created_at", minutesAgo(30));
  else if (filter === "no_answer") query = query.in("status", ["no_answer", "busy"]);
  else if (filter !== "all") query = query.eq("status", filter);

  const { data: calls, error } = await query;
  if (error) throw new Error(`couldn't read calls: ${error.message}`);
  const rows = calls ?? [];

  const leadIds = [...new Set(rows.map((c) => c.lead_id).filter(Boolean))];
  const businessIds = [...new Set(rows.map((c) => c.business_id))];
  const [leads, businesses] = await Promise.all([
    leadIds.length ? supabase.from("leads").select("id, name, phone").in("id", leadIds) : Promise.resolve({ data: [] as { id: string; name: string; phone: string }[] }),
    businessIds.length ? supabase.from("businesses").select("id, name").in("id", businessIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const leadOf = new Map((leads.data ?? []).map((l) => [l.id, l]));
  const nameOf = new Map((businesses.data ?? []).map((b) => [b.id, b.name]));

  return rows.map((c) => {
    const lead = leadOf.get(c.lead_id);
    return {
      id: c.id,
      businessId: c.business_id,
      businessName: nameOf.get(c.business_id) ?? "Unknown account",
      leadName: lead?.name ?? null,
      leadPhone: maskPhone(lead?.phone ?? null),
      status: c.status,
      outcome: c.outcome,
      sentiment: c.sentiment,
      durationSeconds: c.duration,
      chargePaise: c.charge_paise,
      summary: c.summary,
      failureReason: c.failure_reason,
      transcript: transcriptLines(c.transcript),
      createdAt: c.created_at,
    };
  });
}

export type AdminFailure = { id: string; businessId: string; businessName: string; reason: string; message: string; createdAt: string };

export async function listFailures(supabase: AdminClient, options: { businessId?: string; limit?: number } = {}): Promise<AdminFailure[]> {
  let query = supabase.from("call_failures").select("id, business_id, reason, message, created_at").order("created_at", { ascending: false }).limit(options.limit ?? 30);
  if (options.businessId) query = query.eq("business_id", options.businessId);
  const { data } = await query;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((f) => f.business_id))];
  const { data: businesses } = ids.length ? await supabase.from("businesses").select("id, name").in("id", ids) : { data: [] };
  const nameOf = new Map((businesses ?? []).map((b) => [b.id, b.name]));
  return rows.map((f) => ({ id: f.id, businessId: f.business_id, businessName: nameOf.get(f.business_id) ?? "Unknown account", reason: f.reason, message: f.message, createdAt: f.created_at }));
}

export type AdminTestCall = { id: string; businessId: string; businessName: string; phone: string | null; seconds: number | null; chargePaise: number | null; billed: boolean; createdAt: string };

export async function listTestCalls(supabase: AdminClient, options: { businessId?: string; limit?: number } = {}): Promise<AdminTestCall[]> {
  let query = supabase
    .from("studio_test_calls")
    .select("id, business_id, phone, seconds, charge_paise, billed_at, created_at")
    .eq("kind", "test_call")
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 20);
  if (options.businessId) query = query.eq("business_id", options.businessId);
  const { data } = await query;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((t) => t.business_id))];
  const { data: businesses } = ids.length ? await supabase.from("businesses").select("id, name").in("id", ids) : { data: [] };
  const nameOf = new Map((businesses ?? []).map((b) => [b.id, b.name]));
  return rows.map((t) => ({
    id: t.id,
    businessId: t.business_id,
    businessName: nameOf.get(t.business_id) ?? "Unknown account",
    phone: maskPhone(t.phone),
    seconds: t.seconds,
    chargePaise: t.charge_paise,
    billed: !!t.billed_at,
    createdAt: t.created_at,
  }));
}
