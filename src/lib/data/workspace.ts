import { cache } from "react";

import type { AiEmployee, Business } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type OwnerWorkspace = {
  businesses: Business[];
  aiEmployees: AiEmployee[];
  primaryBusiness: Business | null;
};

const EMPTY: OwnerWorkspace = { businesses: [], aiEmployees: [], primaryBusiness: null };

/**
 * The account's businesses and the agents of the one the dashboard shows: the first it joined.
 * Cached per request, since the layout, the access check and the page all ask for it.
 */
export const getOwnerWorkspace = cache(async function getOwnerWorkspace(userId: string): Promise<OwnerWorkspace> {
  const supabase = await createClient();
  if (!supabase) return EMPTY;

  const { data: memberships } = await supabase
    .from("business_members")
    .select("businesses(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  const businesses = (memberships ?? [])
    .flatMap((row) => (row as unknown as { businesses: Business | null }).businesses ?? []);

  const primaryBusiness = businesses[0] ?? null;
  if (!primaryBusiness) return EMPTY;

  const { data: aiEmployees } = await supabase
    .from("ai_employees")
    .select("*")
    .eq("business_id", primaryBusiness.id)
    // Oldest first, as lead routing picks: pages that show "the" agent keep the original one
    // when an owner adds more in the Studio.
    .order("created_at", { ascending: true });

  return {
    businesses,
    aiEmployees: aiEmployees ?? [],
    primaryBusiness,
  };
});
