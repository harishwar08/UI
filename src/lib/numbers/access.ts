import { canManageBusiness } from "@/lib/auth/access";
import type { SessionContext } from "@/lib/auth/session";
import { getOwnerWorkspace } from "@/lib/data/workspace";
import { createAdminClient } from "@/lib/supabase/admin";

/** The business whose phone numbers this login may change, with the server's database client. */
export async function numbersOwner(session: SessionContext) {
  const supabase = createAdminClient();
  if (!supabase) return null;
  const business = (await getOwnerWorkspace(session.userId)).primaryBusiness;
  if (!business || !(await canManageBusiness(supabase, session, business.id))) return null;
  return { supabase, businessId: business.id, userId: session.userId };
}
