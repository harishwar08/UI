/** Setup requests from the landing page's form, for the admin portal to follow up and mark. */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, SetupRequest } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

export const REQUEST_STATUSES = ["new", "contacted", "closed"] as const satisfies readonly SetupRequest["status"][];

export async function listSetupRequests(supabase: AdminClient, status?: SetupRequest["status"]) {
  let query = supabase
    .from("setup_requests")
    .select("id, name, phone, email, business_name, business_type, wants, calls_per_month, languages, notes, status, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw new Error(`couldn't read setup requests: ${error.message}`);
  return data ?? [];
}

export async function setRequestStatus(supabase: AdminClient, id: string, status: SetupRequest["status"]): Promise<boolean> {
  const { data, error } = await supabase.from("setup_requests").update({ status }).eq("id", id).select("id");
  if (error) throw new Error(`couldn't update setup request ${id}: ${error.message}`);
  return (data ?? []).length > 0;
}
