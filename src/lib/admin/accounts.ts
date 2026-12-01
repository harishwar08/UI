/**
 * The admin portal's list of accounts: every business with its owner, how far it has got (agents
 * live, numbers of its own, balance) and whether it may use the platform's number for everything.
 * Read on the service role; only admin pages and routes call it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { getBalancePaise } from "@/lib/billing/credits";
import type { Database } from "@/lib/database.types";
import { isTestAccount } from "@/lib/billing/receipts";

type AdminClient = SupabaseClient<Database>;

export type AdminAccount = {
  businessId: string;
  businessName: string;
  ownerEmail: string | null;
  createdAt: string;
  status: string;
  agents: number;
  liveAgents: number;
  ownNumbers: number;
  balancePaise: number;
  usesPlatformNumber: boolean;
  /** Listed in TEST_ACCOUNT_IDS: its payments get TF receipts, not RF. */
  isTest: boolean;
};

export async function listAccounts(supabase: AdminClient): Promise<AdminAccount[]> {
  const [businesses, owners, configs, numbers] = await Promise.all([
    supabase.from("businesses").select("id, name, email, created_at, status, uses_platform_number").order("created_at", { ascending: false }),
    supabase.from("business_members").select("business_id, user_id").eq("role", "owner"),
    supabase.from("agent_configs").select("business_id, published_at"),
    supabase.from("phone_numbers").select("business_id, status").in("status", ["active", "paused"]),
  ]);
  if (businesses.error) throw new Error(`couldn't read the accounts: ${businesses.error.message}`);

  const ownerIds = [...new Set((owners.data ?? []).map((o) => o.user_id))];
  const { data: profiles } = ownerIds.length ? await supabase.from("profiles").select("id, email").in("id", ownerIds) : { data: [] };
  const emailOf = new Map((profiles ?? []).map((p) => [p.id, p.email]));
  const ownerOf = new Map<string, string>();
  for (const o of owners.data ?? []) if (!ownerOf.has(o.business_id) && emailOf.get(o.user_id)) ownerOf.set(o.business_id, emailOf.get(o.user_id)!);

  const count = <T extends { business_id: string }>(rows: T[] | null, keep: (row: T) => boolean = () => true) => {
    const counts = new Map<string, number>();
    for (const row of rows ?? []) if (keep(row)) counts.set(row.business_id, (counts.get(row.business_id) ?? 0) + 1);
    return counts;
  };
  const agents = count(configs.data);
  const live = count(configs.data, (c) => !!c.published_at);
  const own = count(numbers.data);

  const rows = businesses.data ?? [];
  const balances = await Promise.all(rows.map((b) => getBalancePaise(supabase, b.id).catch(() => 0)));
  return rows.map((b, i) => ({
    businessId: b.id,
    businessName: b.name,
    ownerEmail: ownerOf.get(b.id) ?? b.email ?? null,
    createdAt: b.created_at,
    status: b.status,
    agents: agents.get(b.id) ?? 0,
    liveAgents: live.get(b.id) ?? 0,
    ownNumbers: own.get(b.id) ?? 0,
    balancePaise: balances[i],
    usesPlatformNumber: b.uses_platform_number === true,
    isTest: isTestAccount(b.id),
  }));
}

/** Lets an account call from the platform's number for everything (campaigns, callbacks, Go live), or stops it. */
export async function setPlatformNumber(supabase: AdminClient, businessId: string, allowed: boolean): Promise<boolean> {
  const { data, error } = await supabase.from("businesses").update({ uses_platform_number: allowed }).eq("id", businessId).select("id");
  if (error) throw new Error(`couldn't change the platform number for ${businessId}: ${error.message}`);
  return (data ?? []).length > 0;
}
