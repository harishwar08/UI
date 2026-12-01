import { NextResponse } from "next/server";

import { loadAccessibleEmployee } from "@/lib/auth/access";
import { getSessionContext } from "@/lib/auth/session";
import { readAgentKnowledge, syncAgentKnowledge } from "@/lib/cartesia/agent-knowledge";
import { createAdminClient } from "@/lib/supabase/admin";

async function accessibleEmployeeId(aiEmployeeId: string) {
  const session = await getSessionContext();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const supabase = createAdminClient();
  if (!supabase) return { error: NextResponse.json({ error: "Database client unavailable" }, { status: 500 }) };
  const employee = await loadAccessibleEmployee(supabase, session, aiEmployeeId);
  if (!employee) return { error: NextResponse.json({ error: "AI Employee not found" }, { status: 404 }) };
  return { supabase, employeeId: employee.id };
}

/**
 * Whether an AI employee's Cartesia agent carries its current documents, how much of the
 * knowledge limit they use, and what is left out. Read from the agent itself and never
 * written: syncs happen when documents change, or when the owner presses "Sync now".
 */
export async function GET(request: Request) {
  const target = await accessibleEmployeeId(new URL(request.url).searchParams.get("aiEmployeeId") ?? "");
  if ("error" in target) return target.error;
  return NextResponse.json({ agent: await readAgentKnowledge(target.supabase, target.employeeId) });
}

/** "Sync now": writes the current documents into the agent, for when a sync failed or was missed. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const target = await accessibleEmployeeId(String(body?.aiEmployeeId ?? ""));
  if ("error" in target) return target.error;
  return NextResponse.json({ agent: await syncAgentKnowledge(target.supabase, target.employeeId) });
}
