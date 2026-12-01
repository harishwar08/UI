/**
 * Daily caps on what the Studio does on the platform's bill: AI drafts and edits, practice chat,
 * checks, phone-code calls and transfer-number code calls. Anyone can sign up, so each business gets a fixed
 * number of each a day, counted in the database so every server instance sees the same count
 * (phase 37). Test calls and talks in the browser aren't capped.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, StudioUseKind } from "@/lib/database.types";
import { isMissingFunction } from "@/lib/supabase/rpc";

type AdminClient = SupabaseClient<Database>;

/** null: not capped. */
export const DAILY_LIMITS: Record<StudioUseKind, number | null> = {
  ai: 30,
  chat: 300,
  checks: 40,
  phone_code: 3,
  // Owners test as often as they need (30 Oct): a test call rings any number they type, with no code,
  // and its minutes are paid in credits.
  test_call: null,
  transfer_code: 3,
  // Each clone or added accent costs the platform; a business makes few.
  voice: 5,
  // "Test my number" rings the owner's own phone from their number (numbers/test.ts).
  number_test: 10,
};

const WHAT: Record<StudioUseKind, string> = {
  ai: "AI drafts and edits",
  chat: "practice chat replies",
  checks: "check runs",
  phone_code: "phone-code calls",
  test_call: "test calls",
  transfer_code: "transfer-number code calls",
  voice: "voice recordings and accents",
  number_test: "number test calls",
};

export type StudioUse = "ok" | "limit" | "error";

/** Counts one use for the business: "limit" when today's are used up, "error" when the count couldn't be read. */
export async function takeStudioUse(supabase: AdminClient, businessId: string, kind: StudioUseKind): Promise<StudioUse> {
  const limit = DAILY_LIMITS[kind];
  if (limit === null) return "ok";
  const { data, error } = await supabase.rpc("take_studio_use", { p_business_id: businessId, p_kind: kind, p_limit: limit });
  // Until the phase 37 migration is pushed there is nothing to count against.
  if (isMissingFunction(error)) {
    console.warn(`[Studio] phase 37 isn't applied, so ${WHAT[kind]} aren't capped`);
    return "ok";
  }
  if (error) {
    console.error(`[Studio] couldn't count ${kind} for ${businessId}: ${error.message}`);
    return "error";
  }
  return data === true ? "ok" : "limit";
}

/** What to tell the owner when a use was refused. */
export function refusalFor(kind: StudioUseKind, use: Exclude<StudioUse, "ok">): { error: string; status: number } {
  if (use === "error") return { error: "Couldn't start that just now. Try again in a moment.", status: 503 };
  const after = kind === "ai" ? " You can still edit by hand." : "";
  return { error: `You've used today's ${DAILY_LIMITS[kind]} ${WHAT[kind]}. They reset at midnight.${after}`, status: 429 };
}
