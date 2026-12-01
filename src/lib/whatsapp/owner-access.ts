import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * For the WhatsApp setup routes: the caller must be the business's owner.
 * Routes run on the service-role client, so this check is the tenant boundary.
 */
export async function requireWhatsAppOwner(businessId: unknown) {
  const session = await getSessionContext();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Service unavailable" }, { status: 503 }) };
  if (typeof businessId !== "string" || !businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return { error: NextResponse.json({ error: "Only the business owner can change WhatsApp." }, { status: 403 }) };
  }
  return { session, supabase, businessId };
}
