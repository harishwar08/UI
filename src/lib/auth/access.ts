import type { SupabaseClient } from "@supabase/supabase-js";

import type { SessionContext } from "@/lib/auth/session";
import type { Database } from "@/lib/database.types";

type AdminClient = SupabaseClient<Database>;

/**
 * API routes run on the service-role client, which bypasses RLS, so tenant
 * isolation has to be enforced here instead: an account sees only the
 * businesses it is a member of.
 */
export type AccessScope = { businessIds: string[] };

export async function getAccessScope(
  supabase: AdminClient,
  session: SessionContext
): Promise<AccessScope> {
  const { data } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", session.userId)
    // The first business joined, as the dashboard shows.
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  return { businessIds: (data ?? []).map((row) => row.business_id) };
}

export function canAccessBusiness(scope: AccessScope, businessId: string | null | undefined) {
  if (!businessId) return false;
  return scope.businessIds.includes(businessId);
}

/** The caller's own business, or null for an account that hasn't set one up yet. */
export function primaryBusinessId(scope: AccessScope): string | null {
  return scope.businessIds[0] ?? null;
}

/**
 * Loads an AI employee only if the caller may act on its business. Returns null
 * both when it does not exist and when it belongs to someone else, so callers
 * cannot probe for other tenants' ids.
 */
export async function loadAccessibleEmployee(
  supabase: AdminClient,
  session: SessionContext,
  aiEmployeeId: string
) {
  const { data: employee } = await supabase
    .from("ai_employees")
    .select("*, businesses(*)")
    .eq("id", aiEmployeeId)
    .maybeSingle();

  if (!employee) return null;

  const scope = await getAccessScope(supabase, session);
  return canAccessBusiness(scope, employee.business_id) ? employee : null;
}

/**
 * Stricter than canAccessBusiness: only the business's owner may change where its
 * lead data is sent, since a webhook receives every lead's phone number.
 */
export async function canManageBusiness(
  supabase: AdminClient,
  session: SessionContext,
  businessId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("business_members")
    .select("role")
    .eq("user_id", session.userId)
    .eq("business_id", businessId)
    .maybeSingle();

  return data?.role === "owner";
}
