import { after, NextResponse } from "next/server";

import { syncBusinessAgents } from "@/lib/cartesia/agent-knowledge";
import { canManageBusiness, getAccessScope, primaryBusinessId } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { revokeToken } from "@/lib/google/calendar";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/whatsapp/token-crypto";

/** Stops adding visits to the business's Google Calendar. Visits already added stay there. */
export async function DELETE() {
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const businessId = primaryBusinessId(await getAccessScope(supabase, session));
  if (!businessId || !(await canManageBusiness(supabase, session, businessId))) {
    return NextResponse.json({ error: "Only the business owner can disconnect Google Calendar." }, { status: 403 });
  }

  const { data: connection } = await supabase
    .from("google_calendar_connections")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();
  if (!connection) return NextResponse.json({ deleted: true });

  // Best effort: the owner may already have removed access, and the row must go regardless.
  try {
    await revokeToken(decryptSecret(connection.refresh_token_encrypted));
  } catch (err) {
    console.warn("[Google Calendar disconnect] Could not revoke:", (err as Error).message);
  }
  await supabase.from("google_calendar_connections").delete().eq("id", connection.id);
  // With no calendar, agents stop being told to read visit times back for it.
  after(() => syncBusinessAgents(supabase, businessId));
  return NextResponse.json({ deleted: true });
}
