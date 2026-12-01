import { NextResponse } from "next/server";

import { canManageBusiness } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { deleteAgent } from "@/lib/studio/delete-agent";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Deletes the agent (delete-agent.ts): Studio agents and ones made before the Studio alike. Its
 * calls, leads and the credits they used stay with the business.
 */
export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = await getSessionContext();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  if (!supabase) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const { data: employee } = UUID.test(id) ? await supabase.from("ai_employees").select("business_id").eq("id", id).maybeSingle() : { data: null };
  // Not found and not yours look the same, so other businesses' agent ids cannot be probed.
  if (!employee || !(await canManageBusiness(supabase, session, employee.business_id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const result = await deleteAgent(supabase, { businessId: employee.business_id, employeeId: id });
  return result.ok ? NextResponse.json({ deleted: result.name }) : NextResponse.json({ error: result.error }, { status: result.status });
}
