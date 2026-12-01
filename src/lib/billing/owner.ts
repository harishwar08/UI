import { NextResponse } from "next/server";

import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

/** The signed-in owner's business and an admin client, or the response to send instead. Only owners buy credits. */
export async function billingOwner() {
  const session = await getSessionContext();
  if (!session) return { error: NextResponse.json({ error: "You've been signed out. Sign in again to buy credits." }, { status: 401 }) };

  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Service unavailable" }, { status: 503 }) };

  const businessId = primaryBusinessId(await getAccessScope(supabase, session));
  if (!businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return { error: NextResponse.json({ error: "Only the business owner can buy credits." }, { status: 403 }) };
  }
  return { supabase, session, businessId };
}
